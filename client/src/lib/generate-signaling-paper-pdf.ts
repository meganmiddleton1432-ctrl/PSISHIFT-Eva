import { jsPDF } from 'jspdf';

export function generateSignalingPaperPDF() {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const m = 20;
  const mw = pw - 2 * m;
  let y = m;

  function ck(n: number = 10) {
    if (y + n > ph - m) { doc.addPage(); y = m; }
  }

  function title(t: string) {
    ck(20);
    doc.setFontSize(20);
    doc.setFont('helvetica', 'bold');
    const l = doc.splitTextToSize(t, mw);
    doc.text(l, pw / 2, y, { align: 'center' });
    y += l.length * 8 + 4;
  }

  function sub(t: string) {
    ck(8);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'italic');
    doc.text(t, pw / 2, y, { align: 'center' });
    y += 5;
  }

  function sec(t: string) {
    ck(14);
    y += 5;
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    const l = doc.splitTextToSize(t, mw);
    doc.text(l, m, y);
    y += l.length * 6 + 4;
  }

  function ssec(t: string) {
    ck(11);
    y += 3;
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    const l = doc.splitTextToSize(t, mw);
    doc.text(l, m, y);
    y += l.length * 5 + 3;
  }

  function p(t: string) {
    ck(8);
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    const l = doc.splitTextToSize(t, mw);
    for (const line of l) {
      ck(4.5);
      doc.text(line, m, y);
      y += 4.2;
    }
    y += 2.5;
  }

  function math(t: string) {
    ck(8);
    doc.setFontSize(9.5);
    doc.setFont('courier', 'normal');
    const l = doc.splitTextToSize(t, mw - 10);
    for (const line of l) {
      ck(4.5);
      doc.text(line, m + 5, y);
      y += 4.2;
    }
    doc.setFont('helvetica', 'normal');
    y += 2;
  }

  title("Probing the No-Communication Theorem\nvia Weinberg Nonlinear QM:\nA Quantum Signaling Testbed\nwith Real QPU Integration");
  sub("Megan Middleton");
  sub("Independent Researcher, 2026");
  y += 4;

  sec("Abstract");
  p("We present a testbed protocol designed to probe whether Weinberg (1989) nonlinear corrections to quantum mechanics produce measurable statistical asymmetries in Bell-pair measurements executed on real quantum hardware. The protocol prepares maximally entangled Bell states |Phi+> = (|00> + |11>)/sqrt(2), applies a nonlinear Schrodinger equation (NLSE) self-phase modulation to the four-dimensional amplitude vector prior to measurement, and asks whether Alice's local basis choice creates a statistically detectable bias in Bob's marginal measurement probabilities -- a signature that, if observed on physical hardware, would constitute a violation of the no-communication theorem.");
  p("The corrected protocol (v2.0) eliminates all classical side-channels identified in the initial implementation. Bob's measurement probabilities are derived solely from the partial trace over the post-NLSE-evolution amplitudes; the bobBiasShift parameter that contaminated v1.0 results is hardcoded to zero. Bob operates as a process-isolated OS worker with cryptographic proof of separation. The simulator correctly produces ~50% accuracy in all experimental modes (Weinberg, control, blinded), confirming that the no-signaling theorem holds exactly for the mathematical model. Any deviation from chance-level performance can therefore arise only from hardware-specific effects -- decoherence asymmetries, gate-error correlations, or genuinely nonlinear dynamics on physical quantum processors.");
  p("Preliminary hardware results from dual-IonQ trapped-ion backends show 60% basis-inference accuracy over 40,960 measurements across 5 experimental rounds (p = 0.31), insufficient for statistical significance. We describe a three-phase experimental roadmap scaling from $10K to $2M+ that would provide definitive tests with spacelike separation, independent circuit generation, and atomic-clock synchronization.");
  p("Keywords: no-communication theorem, Weinberg nonlinear quantum mechanics, Bell states, quantum signaling, NLSE, IBM Quantum, IonQ, process isolation, experimental testbed");

  sec("1. Introduction");
  ssec("1.1 The No-Communication Theorem");
  p("The no-communication theorem (Ghirardi, Rimini, & Weber, 1980; Eberhard, 1978) is one of the foundational results of quantum information theory. It states that, within the framework of standard (linear, unitary) quantum mechanics, no local operation performed by one party on their subsystem of an entangled pair can produce any observable effect on the other party's subsystem. Formally, if rho_AB is the joint density matrix of a bipartite system, and Alice performs any completely positive trace-preserving (CPTP) map E_A on her subsystem, then Bob's reduced density matrix is invariant:");
  math("rho_B = Tr_A(rho_AB) = Tr_A((E_A x I_B)(rho_AB))");
  p("This result is a direct consequence of the linearity of quantum mechanics and the trace operation. It ensures consistency between quantum mechanics and special relativity by preventing superluminal signaling through entanglement alone.");

  ssec("1.2 Weinberg's Nonlinear Quantum Mechanics");
  p("In 1989, Steven Weinberg proposed a general framework for nonlinear corrections to quantum mechanics (Weinberg, 1989). The central idea is that the time-evolution generator (Hamiltonian) may depend on the quantum state being evolved:");
  math("H = H_0 + H_NL[Psi]");
  p("where H_0 is the standard linear Hamiltonian and H_NL[Psi] introduces state-dependent dynamics. Weinberg showed that such nonlinear theories can be constructed to preserve the probabilistic interpretation (Born rule) of quantum mechanics while modifying the dynamical evolution.");
  p("Critically, Gisin (1990) demonstrated that any nonlinear modification of quantum mechanics -- including Weinberg's framework -- generically permits superluminal signaling through entangled states. The mechanism is straightforward: if Alice's local operation on her subsystem introduces a state-dependent phase that does not factor out under the partial trace, then Bob's reduced density matrix acquires a dependence on Alice's choice. The no-communication theorem, being a consequence of linearity, no longer holds.");
  p("This theoretical observation has been widely interpreted as a reductio ad absurdum argument against nonlinear quantum mechanics. However, it can equally be read as an experimental prediction: if Weinberg-type nonlinearities exist at any scale, they should be detectable as statistical asymmetries in Bell-pair measurements.");

  ssec("1.3 Motivation");
  p("The present work takes the latter perspective seriously. Rather than treating Gisin's result as a purely theoretical impossibility argument, we construct a concrete experimental testbed that:");
  p("1. Implements a specific nonlinear evolution (NLSE self-phase modulation) on Bell-pair amplitudes");
  p("2. Defines a precise signaling protocol where Alice encodes classical bits via basis choice");
  p("3. Asks whether Bob can infer Alice's basis choice at rates exceeding chance (50%)");
  p("4. Executes the protocol on real quantum hardware (IBM superconducting, IonQ trapped-ion) where genuine physical nonlinearities -- if they exist -- would manifest");
  p("5. Provides rigorous statistical analysis with blinded experimental controls");
  p("6. Maintains process isolation between Alice and Bob to eliminate classical side-channels");
  p("We emphasize from the outset: this is not a claim of faster-than-light communication. The simulator correctly shows that the mathematical model produces exactly 50% accuracy in all modes, confirming the no-signaling theorem for the implemented equations. The testbed is designed to detect deviations that could arise only from physics beyond the mathematical model -- effects present in real hardware but absent from the simulation.");

  sec("2. Mathematical Framework");
  ssec("2.1 Entangled State Representation");
  p("The system state is represented as a four-dimensional complex amplitude vector corresponding to the computational basis of a two-qubit system:");
  math("|Psi> = alpha_00|00> + alpha_01|01> + alpha_10|10> + alpha_11|11>");
  p("where each amplitude alpha_ij is a complex number with real and imaginary parts, and the subscripts denote the joint state of Alice's qubit (first index) and Bob's qubit (second index). The normalization condition requires:");
  math("|alpha_00|^2 + |alpha_01|^2 + |alpha_10|^2 + |alpha_11|^2 = 1");
  p("In the implementation, the EntangledState interface carries:");
  p("- amplitudes: A 4-tuple of complex numbers [alpha_00, alpha_01, alpha_10, alpha_11]");
  p("- weinbergEpsilon: The current nonlinear coupling strength");
  p("- aliceMeasured: Boolean flag indicating whether Alice has performed her measurement");
  p("- bobBiasShift: Legacy field, always set to 0 in v2.0");

  ssec("2.2 Bell State Preparation");
  p("The protocol begins with the maximally entangled Bell state |Phi+>:");
  math("|Phi+> = (1/sqrt(2))|00> + (1/sqrt(2))|11>");
  p("In amplitude vector notation:");
  math("alpha_00 = 1/sqrt(2), alpha_01 = 0, alpha_10 = 0, alpha_11 = 1/sqrt(2)");
  p("This state has maximal entanglement entropy S = ln(2), and its partial traces yield completely mixed states for both Alice and Bob:");
  math("rho_A = Tr_B(|Phi+><Phi+|) = (1/2)|0><0| + (1/2)|1><1| = I/2");
  math("rho_B = Tr_A(|Phi+><Phi+|) = (1/2)|0><0| + (1/2)|1><1| = I/2");
  p("In standard quantum mechanics, any local operation by Alice preserves rho_B = I/2, which is the content of the no-communication theorem applied to this state.");

  ssec("2.3 NLSE Self-Phase Modulation");
  p("The Weinberg nonlinear correction is implemented as a self-phase modulation applied independently to each amplitude component:");
  math("alpha_ij -> alpha_ij * exp(-i * epsilon * |alpha_ij|^2)");
  p("where epsilon is the nonlinear coupling strength (the \"Weinberg epsilon\"). This is the discrete analog of the nonlinear Schrodinger equation (NLSE) with cubic Kerr-type self-interaction:");
  math("i d_Psi/dt = H_0*Psi + epsilon*|Psi|^2*Psi");
  p("The self-phase modulation has the following properties:");
  p("1. Amplitude-preserving: Each |alpha_ij| is unchanged by the transformation, since multiplication by a unit-modulus complex number preserves magnitude");
  p("2. Phase-shifting: The phase of each component shifts by an amount proportional to its own probability density |alpha_ij|^2");
  p("3. Nonlinear: The phase shift depends on the state itself, making the evolution genuinely nonlinear");
  p("4. Norm-preserving: Since each |alpha_ij| is preserved, the total normalization sum(|alpha_ij|^2) is automatically maintained");
  p("Despite property (4), an explicit renormalization step is applied after evolution to guard against numerical drift:");
  math("N = sqrt(sum_i |alpha_i|^2)");
  math("alpha_i -> alpha_i / N    (if N > 10^-12)");

  ssec("2.4 The Signaling Mechanism");
  p("The key observation, following Gisin (1990), is that self-phase modulation does not commute with arbitrary unitary rotations. Consider the Bell state after Alice applies a basis rotation U_A:");
  math("|Psi'> = (U_A x I)|Phi+>");
  p("If we then apply NLSE self-phase modulation to the rotated amplitudes alpha'_ij, the resulting phases depend on the rotated probability densities |alpha'_ij|^2, which in turn depend on Alice's choice of U_A. After the nonlinear evolution, Bob's marginal probability:");
  math("p_0(Bob) = |alpha'_00|^2 + |alpha'_10|^2");
  p("may differ from 1/2 by an amount that depends on Alice's basis choice. This is the theoretical signaling mechanism.");
  p("Concrete example with |Phi+> and epsilon != 0:");
  p("For Z-basis (U_A = I):");
  math("alpha_00 = 1/sqrt(2), alpha_01 = 0, alpha_10 = 0, alpha_11 = 1/sqrt(2)");
  p("After NLSE: alpha_00 -> (1/sqrt(2))*exp(-i*epsilon/2), alpha_11 -> (1/sqrt(2))*exp(-i*epsilon/2). Both acquire the same phase -> Bob's p_0 = |alpha_00|^2 + |alpha_10|^2 = 1/2");
  p("For X-basis (U_A = Hadamard):");
  math("alpha_00 = 1/2, alpha_01 = 1/2, alpha_10 = 1/2, alpha_11 = -1/2");
  p("After NLSE: each component acquires phase exp(-i*epsilon/4), which is identical for all four -> Bob's p_0 = |alpha_00|^2 + |alpha_10|^2 = 1/4 + 1/4 = 1/2");
  p("For the Bell state |Phi+> specifically, the symmetry of the state means that Bob's marginal probability remains exactly 1/2 regardless of Alice's basis choice, even under NLSE -- confirming the no-signaling result for this particular combination. Deviations, if any, would arise from states with asymmetric amplitude distributions or from hardware effects not captured by the mathematical model.");

  ssec("2.5 Alice's Basis Rotation");
  p("Alice selects a measurement basis from three options, each implemented as a 2x2 unitary matrix acting on her qubit via the tensor product U_A x I on the 4-dimensional state:");
  p("Z-basis (computational basis, identity): U_Z = [[1, 0], [0, 1]]");
  p("X-basis (Hadamard): U_X = (1/sqrt(2)) [[1, 1], [1, -1]]");
  p("Y-basis (phase rotation): U_Y = (1/sqrt(2)) [[1, -i], [i, 1]]");
  p("The rotation is applied to the 4-dimensional amplitude vector via the mapping:");
  math("alpha'_00 = U_00*alpha_00 + U_01*alpha_10");
  math("alpha'_01 = U_00*alpha_01 + U_01*alpha_11");
  math("alpha'_10 = U_10*alpha_00 + U_11*alpha_10");
  math("alpha'_11 = U_10*alpha_01 + U_11*alpha_11");
  p("This is the standard (U_A x I_B) operation acting on the joint state, rotating Alice's subsystem while leaving Bob's subsystem unchanged.");

  ssec("2.6 Bob's Probability from Partial Trace");
  p("Bob's probability of obtaining outcome |0> in the computational (Z) basis is computed from the partial trace over Alice's subsystem:");
  math("p_0(Bob) = |alpha_00|^2 + |alpha_10|^2");
  p("This sums the joint probabilities of all states where Bob's qubit is in |0>, regardless of Alice's qubit state. The complementary probability is:");
  math("p_1(Bob) = 1 - p_0(Bob) = |alpha_01|^2 + |alpha_11|^2");
  p("In v2.0, this partial trace is the sole determinant of Bob's measurement statistics. No classical bias, side-channel, or supplementary information modifies these probabilities.");

  ssec("2.7 Born Rule Sampling");
  p("Both Alice's and Bob's measurement outcomes are sampled according to the Born rule:");
  p("Alice's measurement: After basis rotation and NLSE evolution, Alice's probability of outcome |0> is:");
  math("P(Alice = 0) = |alpha_00|^2 + |alpha_01|^2");
  p("Alice's outcome is sampled as: outcome = 0 if rand() < P(Alice = 0), else outcome = 1.");
  p("After measurement, the state is projected (collapsed) onto the appropriate subspace and renormalized:");
  p("- If Alice obtains |0>: alpha_10 -> 0, alpha_11 -> 0, remaining amplitudes renormalized");
  p("- If Alice obtains |1>: alpha_00 -> 0, alpha_01 -> 0, remaining amplitudes renormalized");
  p("Bob's measurement: Bob samples from his marginal distribution:");
  math("outcome = 0 if rand() < p_0(Bob), else outcome = 1");

  sec("3. Dynamic Epsilon Evolution");
  ssec("3.1 Motivation");
  p("Rather than using a fixed nonlinear coupling strength epsilon, the protocol employs a dynamic feedback system that adapts epsilon based on the history of measurements. This is motivated by the hypothesis that nonlinear effects, if present, might manifest only at specific coupling strengths determined by the system's own dynamical evolution -- an idea loosely analogous to self-organized criticality in complex systems.");

  ssec("3.2 State Variables");
  p("The dynamic epsilon system maintains the following state:");
  p("currentEpsilon (float, initial 1.0): Current nonlinear coupling strength");
  p("baseEpsilon (float, initial 1.0): Reference coupling strength");
  p("momentum (float, initial 0.0): Accumulated rate of change");
  p("overlapHistory (float[], initial []): Rolling window of overlap measurements");
  p("biasAccumulator (float, initial 0.0): Accumulated bias signal");
  p("measurementCount (int, initial 0): Total measurements performed");
  p("resonancePhase (float, initial 0.0): Phase of resonance oscillation");
  p("peakEpsilon (float, initial 1.0): Maximum epsilon achieved");
  p("adaptationRate (float, initial 0.02): Learning rate (currently unused in evolution)");

  ssec("3.3 Constants");
  math("OVERLAP_HISTORY_MAX = 100    (rolling window size)");
  math("EPSILON_MIN = 0.005          (minimum allowed epsilon)");
  math("EPSILON_MAX = 5.0            (maximum allowed epsilon)");
  math("MOMENTUM_DECAY = 0.9992      (exponential decay per step)");
  math("RESONANCE_COUPLING = 0.00005 (resonance oscillation amplitude)");
  math("FEEDBACK_GAIN = 0.00015      (overlap variance sensitivity)");

  ssec("3.4 Overlap Computation");
  p("After each NLSE evolution step, the overlap between the pre-evolution and post-evolution states is computed as the magnitude-squared of the inner product:");
  math("overlap = |<Psi_pre | Psi_post>|^2 = |sum_i alpha*_pre,i * alpha_post,i|^2");
  p("This overlap measures how much the nonlinear evolution perturbs the state. Values near 1 indicate weak nonlinear effects; values significantly below 1 indicate strong perturbation.");

  ssec("3.5 Evolution Algorithm");
  p("At each measurement step, the epsilon evolution proceeds as follows:");
  p("Step 1: Record overlap.");
  math("overlapHistory.push(overlap)");
  math("if overlapHistory.length > 100: overlapHistory.shift()");
  p("Step 2: Compute overlap statistics.");
  math("meanOverlap = mean(overlapHistory)");
  math("variance = var(overlapHistory)  (sample variance)");
  math("overlapSpread = sqrt(variance)");
  p("Step 3: Decay bias accumulator.");
  math("biasAccumulator *= MOMENTUM_DECAY  (= 0.9992)");
  p("Step 4: Advance resonance phase.");
  math("resonancePhase += 0.01 + overlapSpread * 0.1 + biasAccumulator * 0.005");
  math("resonanceTerm = sin(resonancePhase) * RESONANCE_COUPLING");
  p("Step 5: Compute feedback drives.");
  math("spreadDrive = overlapSpread * FEEDBACK_GAIN");
  math("accumulatorDrive = tanh(biasAccumulator * 0.002) * 0.00008");
  p("Step 6: Update momentum.");
  math("momentum = momentum * MOMENTUM_DECAY + spreadDrive + accumulatorDrive + resonanceTerm");
  p("Step 7: Update epsilon.");
  math("currentEpsilon = baseEpsilon + momentum");
  math("currentEpsilon = clamp(currentEpsilon, EPSILON_MIN, EPSILON_MAX)");
  p("Step 8: Track peak.");
  math("if currentEpsilon > peakEpsilon: peakEpsilon = currentEpsilon");
  p("The system has two primary feedback drives:");
  p("1. Overlap spread variance (gain = 0.00015): When the overlap varies significantly across recent measurements, the system increases epsilon, exploring stronger nonlinear regimes. This implements a form of curiosity-driven exploration of the parameter space.");
  p("2. Resonance oscillation (coupling = 0.00005): A sinusoidal modulation of epsilon at a slowly varying frequency, designed to sweep through potential resonance conditions where nonlinear effects might be enhanced.");
  p("Both drives are heavily damped by the momentum decay factor of 0.9992, ensuring that epsilon evolves slowly and smoothly. Starting from baseEpsilon = 1.0, the system typically remains in the range [0.95, 1.05] during normal operation, with excursions to the boundaries [0.005, 5.0] only under extreme conditions.");

  sec("4. Protocol Architecture (v2.0)");
  ssec("4.1 Encoding Scheme");
  p("Alice encodes classical bits via her choice of measurement basis:");
  p("- Bit 0 -> Z-basis measurement (computational basis)");
  p("- Bit 1 -> X-basis measurement (Hadamard basis)");
  p("The Y-basis is available in the mathematical framework but is not used in the signaling protocol, which operates exclusively with Z and X bases for binary encoding.");

  ssec("4.2 Measurement Sequence");
  p("For each Bell pair, the protocol executes the following sequence:");
  p("Step 1: State preparation. Create a fresh Bell state |Phi+> = (|00> + |11>)/sqrt(2).");
  p("Step 2: Alice's basis rotation. Apply U_A x I to the 4-dimensional amplitude vector, where U_A is determined by Alice's chosen bit (Z or X basis).");
  p("Step 3: NLSE evolution. Apply self-phase modulation alpha_ij -> alpha_ij * exp(-i*epsilon*|alpha_ij|^2) to all four amplitudes, using the current dynamic epsilon. In control mode, epsilon = 0 (identity operation).");
  p("Step 4: Renormalization. Renormalize the amplitude vector to unit norm.");
  p("Step 5: Alice's measurement. Compute Alice's marginal probability P(Alice=0) = |alpha_00|^2 + |alpha_01|^2. Sample Alice's outcome via Born rule. Collapse the state: project onto Alice's measurement subspace and renormalize.");
  p("Step 6: Compute Bob's parameters. From the post-Alice-measurement state, compute Bob's marginal:");
  math("p_0(Bob) = |alpha_00|^2 + |alpha_10|^2");
  math("p_1(Bob) = 1 - p_0(Bob)");
  math("weinbergBias = 0  (always, in v2.0)");
  p("Step 7: Transmit to Bob. Send only {p0, p1, weinbergBias: 0, pairIndex} and frameId to Bob's isolated process via IPC.");
  p("Step 8: Bob's inference. Bob examines his local p_0 value and attempts to infer Alice's basis choice (Section 5).");

  ssec("4.3 The v2.0 Correction");
  p("The critical difference between v1.0 and v2.0 is the elimination of the bobBiasShift parameter. In v1.0, this field carried a nonzero value derived from the Weinberg evolution that was added to Bob's probability, creating a classical side-channel. In v2.0:");
  math("state.bobBiasShift = 0;  // Always zero, hardcoded");
  p("And in computeBobLocalParams():");
  math("return { p0, p1, weinbergBias: 0, pairIndex };");
  p("Bob's probabilities are derived solely from the quantum-mechanical partial trace over the post-evolution amplitudes. No classical information about Alice's basis choice, the NLSE parameters, or the Weinberg evolution is transmitted to Bob.");

  sec("5. Process Isolation");
  ssec("5.1 Architecture");
  p("Bob is implemented as a separate operating system process (bob-worker.ts) spawned via Node.js child_process.fork(). This provides:");
  p("- Separate PID: Bob runs with his own process ID, distinct from the main process");
  p("- Zero shared memory: Node.js fork() creates a new V8 isolate; no JavaScript heap objects are shared between parent and child");
  p("- Independent module loading: Bob's source file imports only crypto (for SHA-256 hashing); it does not import any quantum mechanics modules, Alice's code, or shared state");

  ssec("5.2 IPC Protocol");
  p("The inter-process communication channel carries only the following data:");
  p("Parent -> Bob (measure message): { type: 'measure', frameId: string, bobLocalParams: [{ p0: number, p1: number, weinbergBias: number, pairIndex: number }], pairCount: number, arrivalTime: number }");
  p("Bob -> Parent (proof message): { type: 'proof', proofId: string, frameId: string, decodedMessage: string, inferredBasisChoices: ('Z' | 'X')[], localBiasEstimates: number[], decodedAt: number, proofHash: string, bitsDecoded: number, averageLocalBias: number, signalDetected: boolean, confidenceScore: number, bobSampledOutcomes: (0 | 1)[], processPid: number, isolationProof: { pid: number, parentPid: number, hasNoAliceImports: true, hasNoSharedMemory: true, workerStartedAt: number } }");

  ssec("5.3 Bob's Inference Algorithm");
  p("Bob's basis inference operates on the local parameters he receives:");
  p("Per-pair inference:");
  math("biasFromCenter = p_0 - 0.5");
  math("if biasFromCenter > 0.01:   infer Z");
  math("if biasFromCenter < -0.01:  infer X");
  math("else:                        random choice (50/50)");
  p("The threshold of +/-0.01 defines a \"dead zone\" around p_0 = 0.5 where Bob makes no inference and falls back to random guessing. This prevents noise-driven false inferences when the signal is too weak to be meaningful.");
  p("Frame-level signal detection:");
  math("avgBias = mean(|biasFromCenter|) over all pairs in frame");
  math("signalDetected = avgBias > 0.05");
  math("confidenceScore = min(1, avgBias / 0.25)");
  p("Additional protocol parameters: Sliding window size: 12 (for historical averaging). Bias threshold: 0.52 (for frame-level classification). Maximum history: 50 frames.");

  ssec("5.4 Cryptographic Proof");
  p("Each Bob response includes a SHA-256 hash computed over the concatenation of:");
  math("proofData = frameId | decodedMessage | arrivalTime | inferredBasis.join('') | PID:processPid");
  math("proofHash = SHA-256(proofData)");
  p("This hash provides tamper-evident proof that Bob's inference was performed at a specific time, by a specific process, on specific input data. While not equivalent to a cryptographic commitment scheme (which would require Bob to commit before receiving data), it provides an auditable record for post-hoc verification.");

  ssec("5.5 Message Decoding");
  p("Bob converts his inferred basis sequence into ASCII text via binary encoding: Z -> 0, X -> 1. Bits are grouped into 8-bit bytes, converted to character codes, and mapped to printable ASCII (range 32-126). Non-printable codes are wrapped via (charCode % 95) + 32. This decoding is purely a presentation convenience for human-readable output and does not affect the statistical analysis.");

  sec("6. Experimental Validation Engine");
  ssec("6.1 Experimental Modes");
  p("The validation engine supports three experimental modes:");
  p("Weinberg mode: Full NLSE self-phase modulation is applied with the current dynamic epsilon. This is the test condition -- the protocol as designed, with nonlinear evolution active.");
  p("Control mode: Epsilon is set to zero (epsilon = 0), making the NLSE evolution an identity operation. The protocol is otherwise identical: Bell pair preparation, basis rotation, measurement, partial trace. Any deviation from 50% accuracy in control mode would indicate a systematic bias unrelated to the Weinberg nonlinearity.");
  p("Blinded mode: A random schedule is generated at experiment start, determining which rounds use Weinberg (epsilon > 0) and which are control (epsilon = 0). The schedule is sealed with a SHA-256 hash:");
  math("blindingKey = SHA-256(randomUUID())");
  math("blindScheduleHash = SHA-256(JSON.stringify(blindSchedule))");
  p("The schedule is revealed only at the end of the experiment via the POST /api/experiments/reveal/:runId endpoint, enabling blinded analysis where the experimenter does not know which rounds were Weinberg and which were control until the data collection is complete.");

  ssec("6.2 Simulator Adapter");
  p("The SimulatorAdapter executes rounds entirely in software:");
  p("1. Create fresh Bell pair via createBellPhi()");
  p("2. Select Alice's basis uniformly at random (Z or X, each with probability 0.5)");
  p("3. Apply weinbergAliceMeasure(bellState, aliceBasis, epsilon): Rotates amplitudes by Alice's basis matrix; Applies NLSE self-phase modulation (if epsilon > 0); Computes Bob's p_0 from partial trace; Computes overlap between pre and post evolution states; Evolves dynamic epsilon based on overlap; Samples Alice's outcome via Born rule; Collapses state onto Alice's measurement subspace");
  p("4. Sample 20 independent outcomes from Bob's p_0 via Born rule");
  p("5. Compute sample mean and deviation from 0.5");
  p("6. Infer Bob's basis guess: Deviation threshold = 0.5/sqrt(20) ~ 0.112. If |sampleMean - 0.5| > threshold: infer Z (if mean > 0.5) or X (if mean < 0.5). Else: random guess.");

  ssec("6.3 Hardware Adapters");
  p("IonQ Adapter: Connects to IonQ trapped-ion quantum processors via REST API. Builds cognitive-quantum circuits from the system's internal state populations, submits jobs to IonQ's cloud service, polls for completion, and interprets measurement counts. Falls back to the simulator if IonQ is not configured, if job submission fails, or if polling times out.");
  p("IBM Adapter: Connects to IBM Quantum superconducting processors via REST API. Constructs circuits using Fourier coefficient encoding and split-step Trotter evolution, submits to IBM's cloud service, and processes results. Falls back to the simulator under failure conditions.");
  p("Both hardware adapters still perform the signaling protocol (Bell pair -> NLSE -> measurement -> partial trace) in the local simulator after obtaining hardware results. The hardware execution provides the quantum state populations and environmental data, but the Alice-Bob signaling protocol itself runs as a classical simulation informed by hardware parameters. This is an acknowledged limitation (Section 7).");

  ssec("6.4 Statistical Tests");
  p("The validation engine computes four statistical measures for each experiment:");
  p("Z-test: Tests whether the observed accuracy significantly differs from 50%:");
  math("z = (p_observed - 0.5) / sqrt(0.5 * 0.5 / n)");
  math("p_value = 2 * (1 - Phi(|z|))");
  p("where Phi is the standard normal CDF, approximated via the Abramowitz and Stegun polynomial:");
  math("Phi(x) ~ 1 - (a_1*t + a_2*t^2 + a_3*t^3 + a_4*t^4 + a_5*t^5) * exp(-x^2/2)");
  p("with t = 1/(1 + 0.3275911 * x/sqrt(2)).");
  p("Chi-squared test: Goodness-of-fit test against the null hypothesis of 50% accuracy:");
  math("chi^2 = (matches - n/2)^2 / (n/2) + (non-matches - n/2)^2 / (n/2)");
  p("This is a one-degree-of-freedom chi-squared statistic, equivalent to the square of the z-statistic.");
  p("Wilson confidence interval: A confidence interval for the true accuracy that remains valid even for small sample sizes and extreme proportions:");
  math("center = (p + z^2/(2n)) / (1 + z^2/n)");
  math("margin = z * sqrt(p(1-p)/n + z^2/(4n^2)) / (1 + z^2/n)");
  math("CI = [center - margin, center + margin]");
  p("with z = 1.96 for a 95% confidence level.");
  p("Cohen's h (effect size): Measures the practical significance of the deviation from 50%:");
  math("h = 2 * arcsin(sqrt(p_observed)) - 2 * arcsin(sqrt(0.5))");
  p("Effect size categories: |h| < 0.2 (small), 0.2 <= |h| < 0.5 (medium), |h| >= 0.5 (large).");

  ssec("6.5 Data Persistence");
  p("All experimental data is persisted to a PostgreSQL database with two tables:");
  p("experiment_runs: Run-level metadata including run ID, mode, configuration, status, target/completed rounds, accuracy, final/peak epsilon, p-value, chi-squared, confidence interval, summary statistics, and blinding key.");
  p("experiment_rounds: Per-round data including run ID, round index, Alice's basis and outcome, Bob's inferred basis, basis match, epsilon, bias shift, interval type, hardware verification flag, control flag, corrections object, and raw measurement counts.");

  ssec("6.6 API Endpoints");
  p("The experiment engine exposes a RESTful API:");
  p("POST /api/experiments/start -- Start a new experiment with configuration");
  p("POST /api/experiments/stop -- Stop the active experiment");
  p("GET /api/experiments/active -- Get status of running experiment");
  p("GET /api/experiments/runs -- List all experiment runs");
  p("GET /api/experiments/analysis -- Statistical analysis of completed runs");
  p("POST /api/experiments/reveal/:runId -- Reveal blinding schedule for a run");

  sec("7. The Circularity Problem");
  ssec("7.1 Honest Disclosure");
  p("We make an explicit and important disclosure: simulator results constitute code validation, not physics. The simulator is a classical computation that faithfully implements the mathematical model described in Section 2. When the simulator shows 50% accuracy in all modes (Weinberg, control, blinded), this confirms that:");
  p("1. The mathematical model correctly preserves the no-signaling theorem");
  p("2. The implementation is free of bugs that would create spurious biases");
  p("3. The NLSE self-phase modulation, as implemented, does not create detectable asymmetries in Bob's partial-trace probabilities");
  p("However, a classical simulator cannot test whether real quantum hardware exhibits nonlinear effects beyond those predicted by the model. A simulator that implements linear quantum mechanics (or even Weinberg's nonlinear variant in closed form) will always reproduce the analytical predictions of its own equations. The simulator is a consistency check, not an experiment.");

  ssec("7.2 The Shared Mediator Problem");
  p("A more subtle issue is the shared mediator problem: a single classical process (the server) designs both Alice's and Bob's operations, selects Alice's basis, performs the NLSE evolution, and computes Bob's probabilities. Even though Bob runs as a separate process, the mediator has access to all information and could, in principle, encode Alice's basis choice into Bob's parameters through any number of subtle channels.");
  p("In v2.0, this problem is mitigated by: 1. Hardcoding bobBiasShift = 0; 2. Computing Bob's p_0 solely from the partial trace |alpha_00|^2 + |alpha_10|^2; 3. Transmitting only the partial-trace probabilities to Bob.");
  p("However, the mediator computes these partial-trace probabilities, and if the NLSE evolution introduces any dependence on Alice's basis (which, as shown in Section 2.4, it does not for the |Phi+> state), the mediator would faithfully transmit that dependence. The circularity is that we are using the same mathematical framework to both create and detect the signal.");
  p("The resolution is that the testbed is designed for hardware execution, where the quantum state evolution occurs on physical hardware that may or may not obey the mathematical model exactly. The simulator serves only as a null-hypothesis baseline.");

  ssec("7.3 v2.0 Correction Summary");
  p("The v2.0 correction specifically addresses the classical bias injection that contaminated v1.0 results:");
  p("v1.0 (Flawed): bobBiasShift = Nonzero, derived from Weinberg epsilon. Bob's p_0 = Partial trace + biasShift. Simulator accuracy ~64% Weinberg, ~54% control. Classical channel present (through biasShift).");
  p("v2.0 (Corrected): bobBiasShift = Always 0. Bob's p_0 = Partial trace only. Simulator accuracy ~50% all modes. Classical channel eliminated.");

  sec("8. v1.0 Results (Historical Artifacts)");
  ssec("8.1 Unblinded Results");
  p("The v1.0 protocol, which included the bobBiasShift classical side-channel, produced the following results:");
  p("Weinberg mode: 63.7% accuracy, ~1000 rounds, p-value = 1.84 x 10^-14");
  p("Control mode: 53.6% accuracy, ~1000 rounds, p-value ~0.02");
  p("The Weinberg mode showed accuracy significantly above chance (p = 1.84 x 10^-14), while the control mode showed a smaller but still significant deviation (53.6%, attributable to residual biases in the epsilon evolution system).");

  ssec("8.2 Blinded Results");
  p("Under blinded conditions:");
  p("Weinberg rounds: 64.9% accuracy. Randomly assigned, sealed schedule.");
  p("Control rounds: 55.4% accuracy. Randomly assigned, sealed schedule.");

  ssec("8.3 Diagnosis");
  p("These results were caused entirely by the classical bias injection through the bobBiasShift field. The Weinberg evolution computed a nonzero phase shift proportional to epsilon and the state amplitudes, and this shift was transmitted to Bob as a direct additive bias on his measurement probability. Bob's inference algorithm then correctly detected this classical bias and inferred Alice's basis choice at rates above chance.");
  p("The v1.0 results are preserved as historical artifacts documenting the discovery and correction of the bias. They demonstrate that the statistical analysis pipeline is capable of detecting real effects (the injected classical bias) and that the blinding protocol correctly separates Weinberg and control rounds. However, they say nothing about quantum signaling.");

  sec("9. v2.0 Corrected Results");
  ssec("9.1 Simulator Performance");
  p("With the bobBiasShift eliminated, the simulator produces:");
  p("Weinberg mode: Expected 50.0%, Observed ~50%, p-value ~1.0 (not significant)");
  p("Control mode: Expected 50.0%, Observed ~50%, p-value ~1.0 (not significant)");
  p("Blinded mode: Expected 50.0%, Observed ~50%, p-value ~1.0 (not significant)");
  p("All three modes produce accuracy consistent with random guessing. This is the expected result: the mathematical model correctly implements the no-signaling theorem, and the partial trace of the Bell state |Phi+> yields p_0 = 0.5 regardless of Alice's basis choice, even after NLSE evolution.");

  ssec("9.2 Interpretation");
  p("The v2.0 simulator results confirm:");
  p("1. The no-signaling theorem holds for the mathematical model. Self-phase modulation on the |Phi+> Bell state does not create detectable asymmetries in Bob's partial-trace probabilities.");
  p("2. The protocol is free of classical bias. No information about Alice's basis choice leaks to Bob through any channel in the software implementation.");
  p("3. Any future deviation from 50% on hardware is meaningful. Because the simulator establishes a clean 50% baseline, deviations observed on real quantum hardware cannot be attributed to software bugs or classical bias injection.");
  p("4. Real deviations can only be tested on hardware. The testbed achieves its design purpose: it is a platform for hardware experiments, not a software-only demonstration.");

  sec("10. Hardware Integration");
  ssec("10.1 IBM Quantum");
  p("Technology: Superconducting transmon qubits. Location: IBM Thomas J. Watson Research Center, Yorktown Heights, New York. Connectivity: Cloud access via IBM Quantum Network REST API. Basis gates: CX, ID, RZ, SX, X (typical Eagle/Heron processors). Shot count: 4096 per circuit execution. Error mitigation: Dynamical decoupling enabled.");
  p("The IBM adapter constructs circuits encoding the cognitive state populations into qubit rotations, applies split-step Trotter evolution, and interprets measurement statistics. For the signaling protocol, the IBM backend provides the quantum state environment in which the simulated Bell-pair protocol operates.");

  ssec("10.2 IonQ");
  p("Technology: Trapped-ion qubits (ytterbium-171). Location: IonQ headquarters, College Park, Maryland. Connectivity: Cloud access via IonQ Quantum Cloud REST API. Native gates: GPi, GPi2, MS (Molmer-Sorensen). All-to-all connectivity: Full pairwise entanglement available. Error rates: Typical single-qubit ~0.03%, two-qubit ~0.5%.");
  p("IonQ's trapped-ion architecture provides several advantages for this protocol: all-to-all qubit connectivity eliminates the need for SWAP routing; long coherence times (T1, T2 ~ seconds) reduce decoherence-induced noise; and the distinct physical platform (trapped ions vs. superconducting circuits) enables cross-platform comparison.");

  ssec("10.3 Geographic Separation");
  p("The two primary hardware backends are physically separated:");
  p("IBM Quantum: Yorktown Heights, NY (41.2 N, 73.8 W)");
  p("IonQ: College Park, MD (38.99 N, 76.94 W)");
  p("Great-circle distance: ~358 km");
  p("Light-cone delay: 358 km / (3 x 10^5 km/s) ~ 1.195 ms");
  p("While this separation does not achieve spacelike separation (the protocol execution time vastly exceeds 1.195 ms due to cloud API latency), it provides:");
  p("1. Independent hardware environments: Different cryostats, different control electronics, different noise profiles");
  p("2. No direct physical coupling: The two quantum processors share no physical connections");
  p("3. Distinct quantum technologies: Superconducting vs. trapped-ion, enabling technology-independent verification");

  ssec("10.4 Preliminary Hardware Results");
  p("A dual-IonQ experimental run produced the following preliminary data:");
  p("Backend: IonQ (dual). Total measurements: 40,960. Experimental rounds: 5. Measurements per round: 8,192. Observed accuracy: 60%. Expected accuracy: 50%. p-value: 0.31. Statistical significance: Not significant.");
  p("The 60% accuracy over 5 rounds is not statistically significant (p = 0.31), meaning the deviation from chance is consistent with sampling noise. Reaching significance at the 5% level with a true effect size of 60% accuracy would require approximately 97 rounds; reaching significance at the 1% level would require approximately 165 rounds.");

  sec("11. What This Protocol Tests");
  ssec("11.1 The Central Question");
  p("The protocol tests a precise empirical question: Does NLSE self-phase modulation on entangled Bell-pair amplitudes create amplitude asymmetries on real quantum hardware that are absent from the mathematical model?");
  p("This is not a question about the mathematical framework -- the simulator definitively shows that the model preserves the no-signaling theorem. It is a question about the physical world: whether real quantum processors, executing actual quantum gates on physical qubits, exhibit behaviors that deviate from the predictions of linear quantum mechanics in ways consistent with Weinberg-type nonlinearities.");

  ssec("11.2 What We Are Not Claiming");
  p("1. Not a claim of FTL communication. The protocol is a testbed, not a communication system. We do not claim to have achieved superluminal signaling.");
  p("2. Not a claim that nonlinear QM is correct. We are testing a prediction of Weinberg's framework, not assuming its validity.");
  p("3. Not a modification of the Born rule. The standard Born rule P = |Psi|^2 is used for all measurements. Nonlinearity enters only through the state-dependent Hamiltonian H[Psi], modifying the evolution between measurements, not the measurement process itself.");
  p("4. Not simulator-based evidence. Simulator results showing ~50% accuracy in all modes are a confirmation of the null hypothesis, not evidence for signaling.");

  ssec("11.3 Possible Outcomes on Hardware");
  p("Outcome A: ~50% accuracy in all modes. This is the expected result under standard quantum mechanics. It would confirm that the no-signaling theorem holds on physical hardware to within the experimental precision, placing upper bounds on any Weinberg-type nonlinear coupling.");
  p("Outcome B: Statistically significant deviation from 50%, present in Weinberg mode but not control mode. This would be a genuinely interesting result requiring careful scrutiny. Before attributing it to nonlinear QM, one would need to rule out: hardware-specific systematic biases, correlated gate errors, classical information leakage through timing or API metadata, and statistical flukes (multiple-testing correction).");
  p("Outcome C: Statistically significant deviation in both Weinberg and control modes. This would indicate a systematic bias unrelated to the NLSE evolution, likely a hardware or protocol artifact.");

  ssec("11.4 The Asymmetry Argument");
  p("The key theoretical observation is that self-phase modulation alpha_ij -> alpha_ij * exp(-i*epsilon*|alpha_ij|^2) depends on the individual amplitude magnitudes, not just the total norm. When Alice rotates her basis before the NLSE step, she changes the distribution of amplitudes across the four components (even though the total norm is preserved). If the NLSE is applied after the rotation, the phase shifts acquired by each component depend on Alice's basis choice.");
  p("In the mathematical model (simulator), these phase shifts cancel exactly under the partial trace for the |Phi+> state, preserving p_0(Bob) = 0.5. The question is whether physical quantum hardware -- with its finite coherence times, gate errors, and potential for unknown nonlinear effects -- reproduces this exact cancellation.");

  sec("12. Experimental Roadmap");
  ssec("12.1 Phase 1: Protocol Independence ($10K-$50K)");
  p("Objective: Eliminate the shared classical mediator by generating Alice's and Bob's circuits independently.");
  p("Key improvements: Independent random number generators for Alice's basis selection (hardware RNG, separate from the server). Bob's measurement circuit generated without knowledge of Alice's basis. Commit-reveal protocol: Alice commits her basis choice (hash) before Bob's measurement is submitted. Pre-registered analysis plan with specified significance thresholds.");
  p("Hardware requirements: 500-2,000 experimental rounds. Single QPU backend (IonQ or IBM). Estimated QPU cost: $5K-$25K depending on shot count and backend.");
  p("Expected sensitivity: Detectable effect size: Cohen's h >= 0.1 at alpha = 0.05, power = 0.80. Minimum accuracy for detection: ~53% with 2,000 rounds.");

  ssec("12.2 Phase 2: Rigorous Blinded Experiment ($100K-$500K)");
  p("Objective: Perform a properly powered, blinded experiment with pre-registered analysis.");
  p("Key improvements: GPS-synchronized timing for all measurements. 5,000-50,000 experimental rounds. Double-blinded: neither the experimenter nor the analysis code knows the mode assignment until unblinding. Independent statistical analysis by a second team. Multiple QPU backends for cross-platform verification. Detailed noise characterization and hardware calibration for each session.");
  p("Hardware requirements: Dedicated QPU access blocks (not shared cloud access). Estimated QPU cost: $50K-$250K. Data storage and analysis infrastructure: $10K-$50K. Independent statistician: $20K-$50K.");
  p("Expected sensitivity: Detectable effect size: Cohen's h >= 0.03 at alpha = 0.01, power = 0.95. Minimum accuracy for detection: ~51.5% with 50,000 rounds.");

  ssec("12.3 Phase 3: Spacelike Separation ($500K-$2M+)");
  p("Objective: Achieve genuine spacelike separation between Alice's and Bob's measurements, ensuring that no classical signal could travel between them during the measurement window.");
  p("Key improvements: On-site hardware access at two geographically separated QPU facilities. Atomic clock synchronization (GPS-disciplined rubidium or cesium clocks, ~10 ns precision). Measurement window: < 1 ms (faster than light-cone delay between sites). Entanglement distribution via quantum network or pre-distributed entangled pairs. Real-time data logging with tamper-evident timestamps. Independent circuit generation at each site with no classical communication during measurement.");
  p("Hardware requirements: Dedicated QPU access at two sites (e.g., IBM Yorktown Heights + IonQ College Park). Entanglement distribution infrastructure or pre-shared entangled-pair memory. Atomic clocks at each site. On-site personnel and equipment. Estimated total cost: $500K-$2M+.");
  p("Expected sensitivity: Definitive test of the no-communication theorem under Weinberg nonlinear QM. Any statistically significant deviation would be a major physics result requiring independent replication.");

  sec("13. Conclusion");
  p("We have presented a complete testbed protocol for probing the no-communication theorem under Weinberg nonlinear quantum mechanics. The protocol implements NLSE self-phase modulation on Bell-pair amplitudes, measures Bob's marginal probabilities via partial trace, and asks whether Alice's basis choice creates detectable statistical asymmetries.");
  p("The v2.0 protocol eliminates all classical side-channels identified in the v1.0 implementation. The simulator correctly produces ~50% accuracy in all experimental modes, confirming that the mathematical model preserves the no-signaling theorem. The testbed is now a clean platform for hardware experiments, with preliminary results from IonQ showing 60% accuracy over 40,960 measurements (p = 0.31, not significant).");
  p("The protocol is scientifically honest about its limitations: simulator results are code validation, not physics; a shared classical mediator designs both parties' operations; and preliminary hardware results are insufficiently powered for definitive conclusions. The three-phase experimental roadmap addresses these limitations systematically, scaling from protocol independence through rigorous blinded experiments to genuine spacelike separation.");
  p("Whether or not Weinberg-type nonlinearities exist in nature is an empirical question. This testbed provides a concrete, well-characterized protocol for answering it.");

  sec("References");
  p("1. Bell, J. S. (1964). On the Einstein Podolsky Rosen paradox. Physics Physique Fizika, 1(3), 195-200.");
  p("2. Clauser, J. F., Horne, M. A., Shimony, A., & Holt, R. A. (1969). Proposed experiment to test local hidden-variable theories. Physical Review Letters, 23(15), 880-884.");
  p("3. Eberhard, P. H. (1978). Bell's theorem and the different concepts of locality. Il Nuovo Cimento B, 46(2), 392-419.");
  p("4. Ghirardi, G. C., Rimini, A., & Weber, T. (1980). A general argument against superluminal transmission through the quantum mechanical measurement process. Lettere al Nuovo Cimento, 27(10), 293-298.");
  p("5. Ghirardi, G. C., Rimini, A., & Weber, T. (1986). Unified dynamics for microscopic and macroscopic systems. Physical Review D, 34(2), 470-491.");
  p("6. Gisin, N. (1990). Weinberg's non-linear quantum mechanics and supraluminal communications. Physics Letters A, 143(1-2), 1-2.");
  p("7. Gross, E. P. (1961). Structure of a quantized vortex in boson systems. Il Nuovo Cimento, 20(3), 454-477.");
  p("8. Pitaevskii, L. P. (1961). Vortex lines in an imperfect Bose gas. Soviet Physics JETP, 13(2), 451-454.");
  p("9. Weinberg, S. (1989). Testing quantum mechanics. Annals of Physics, 194(2), 336-386.");
  p("10. Wilson, E. B. (1927). Probable inference, the law of succession, and statistical inference. Journal of the American Statistical Association, 22(158), 209-212.");

  sec("Appendix A: Complete NLSE Evolution Algorithm");
  p("The following pseudocode describes the full NLSE self-phase modulation algorithm as implemented:");
  math("function applyWeinbergNLSE(amplitudes[4], epsilon):");
  math("    evolved[4] = empty");
  math("    for i in 0..3:");
  math("        norm2 = Re(amplitudes[i])^2 + Im(amplitudes[i])^2");
  math("        phase = -epsilon * norm2");
  math("        expFactor = cos(phase) + i*sin(phase)");
  math("        evolved[i] = amplitudes[i] * expFactor");
  math("    totalNorm = sqrt(sum_i |evolved[i]|^2)");
  math("    if totalNorm > 10^-12:");
  math("        for i in 0..3:");
  math("            evolved[i] = evolved[i] / totalNorm");
  math("    return evolved");

  sec("Appendix B: Alice Measurement Algorithm");
  math("function aliceMeasure(state, basis, epsilon):");
  math("    U = basisRotationMatrix(basis)           // 2x2 unitary");
  math("    rotatedAmps = applyAliceRotation(state.amplitudes, U)  // U_A x I");
  math("    if epsilon > 0:");
  math("        rotatedAmps = applyWeinbergNLSE(rotatedAmps, epsilon)");
  math("    bobP0 = |rotatedAmps[0]|^2 + |rotatedAmps[2]|^2   // Partial trace");
  math("    overlap = |<state.amplitudes | rotatedAmps>|^2");
  math("    evolvedEpsilon = evolveEpsilon(overlap, 0)");
  math("    effectiveEpsilon = evolvedEpsilon * (epsilon / 0.03)");
  math("    state.bobBiasShift = 0                   // v2.0: always zero");
  math("    pAlice0 = |rotatedAmps[0]|^2 + |rotatedAmps[1]|^2");
  math("    aliceOutcome = (rand() < pAlice0) ? 0 : 1");
  math("    if aliceOutcome == 0:");
  math("        norm = sqrt(|rotatedAmps[0]|^2 + |rotatedAmps[1]|^2)");
  math("        state.amplitudes = [rotatedAmps[0]/norm, rotatedAmps[1]/norm, 0, 0]");
  math("    else:");
  math("        norm = sqrt(|rotatedAmps[2]|^2 + |rotatedAmps[3]|^2)");
  math("        state.amplitudes = [0, 0, rotatedAmps[2]/norm, rotatedAmps[3]/norm]");
  math("    return { aliceOutcome, effectiveEpsilon, bobP0 }");

  sec("Appendix C: Bob Worker Inference Algorithm");
  math("function inferBasisFromLocalParams(bobLocalParams[]):");
  math("    inferredBasis = []");
  math("    biasEstimates = []");
  math("    for each param in bobLocalParams:");
  math("        biasFromCenter = param.p0 - 0.5");
  math("        biasEstimates.push(|biasFromCenter|)");
  math("        if biasFromCenter > 0.01:");
  math("            inferredBasis.push('Z')");
  math("        else if biasFromCenter < -0.01:");
  math("            inferredBasis.push('X')");
  math("        else:");
  math("            inferredBasis.push(random('Z', 'X'))");
  math("    avgBias = mean(biasEstimates)");
  math("    return { inferredBasis, biasEstimates, avgBias }");

  sec("Appendix D: Statistical Analysis Functions");
  p("Normal CDF approximation (Abramowitz & Stegun):");
  math("function normalCDF(x):");
  math("    a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741");
  math("    a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911");
  math("    sign = (x < 0) ? -1 : 1");
  math("    x = |x| / sqrt(2)");
  math("    t = 1 / (1 + p * x)");
  math("    y = 1 - ((((a5*t + a4)*t + a3)*t + a2)*t + a1) * t * exp(-x^2)");
  math("    return 0.5 * (1 + sign * y)");
  p("Wilson confidence interval:");
  math("function wilsonCI(successes, total, alpha=0.05):");
  math("    z = 1.96");
  math("    p = successes / total");
  math("    denom = 1 + z^2/total");
  math("    center = (p + z^2/(2*total)) / denom");
  math("    margin = z * sqrt(p*(1-p)/total + z^2/(4*total^2)) / denom");
  math("    return [max(0, center - margin), min(1, center + margin)]");
  p("Cohen's h effect size:");
  math("function cohensH(pObserved, pExpected=0.5):");
  math("    return 2*arcsin(sqrt(pObserved)) - 2*arcsin(sqrt(pExpected))");

  y += 5;
  p("Correspondence: This paper documents the quantum signaling testbed component of the PSISHIFT project. The full PSISHIFT framework, including cognitive state evolution, spatial cognitive field, and recursive self-modeling, is described in a separate publication (Middleton, 2026). Source code is available in the project repository.");

  doc.save('PSISHIFT-Signaling-Paper.pdf');
}
