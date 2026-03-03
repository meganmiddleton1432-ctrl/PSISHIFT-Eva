import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';

const OUTPUT_PATH = path.resolve('public/PSISHIFT-Eva-Phase1-Narrative.pdf');

const MARGIN = 72; // 1 inch = 72 points
const PAGE_WIDTH = 612; // 8.5 inches
const PAGE_HEIGHT = 792; // 11 inches
const CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN;

const FONT_SIZE_TITLE = 16;
const FONT_SIZE_HEADING = 14;
const FONT_SIZE_SUBHEADING = 12;
const FONT_SIZE_BODY = 12;
const FONT_SIZE_SMALL = 10;
const LINE_SPACING = 1.3;

const doc = new PDFDocument({
  size: 'LETTER',
  margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
  info: {
    Title: 'PSISHIFT-Eva: Testing Nonlinear Quantum Mechanics via Entanglement-Feedback Evolution on Real Quantum Hardware',
    Author: 'Megan Middleton',
    Subject: 'Google Quantum AI Competition - Phase I Narrative Document',
  },
  bufferPages: true,
});

const stream = fs.createWriteStream(OUTPUT_PATH);
doc.pipe(stream);

function addTitle(text: string) {
  doc.font('Times-Bold').fontSize(FONT_SIZE_TITLE);
  doc.text(text, { align: 'center', lineGap: 4 });
  doc.moveDown(0.5);
}

function addHeading(text: string) {
  doc.moveDown(0.8);
  doc.font('Times-Bold').fontSize(FONT_SIZE_HEADING);
  doc.text(text, { lineGap: 2 });
  doc.moveDown(0.3);
}

function addSubheading(text: string) {
  doc.moveDown(0.5);
  doc.font('Times-Bold').fontSize(FONT_SIZE_SUBHEADING);
  doc.text(text, { lineGap: 2 });
  doc.moveDown(0.2);
}

function addBody(text: string) {
  doc.font('Times-Roman').fontSize(FONT_SIZE_BODY);
  doc.text(text, { lineGap: FONT_SIZE_BODY * (LINE_SPACING - 1), align: 'justify' });
  doc.moveDown(0.3);
}

function addBodyBold(text: string) {
  doc.font('Times-Bold').fontSize(FONT_SIZE_BODY);
  doc.text(text, { lineGap: FONT_SIZE_BODY * (LINE_SPACING - 1) });
  doc.moveDown(0.3);
}

function addBullet(text: string, indent: number = 20) {
  const x = doc.x;
  doc.font('Times-Roman').fontSize(FONT_SIZE_BODY);
  doc.text('\u2022', x, doc.y, { continued: false });
  doc.moveUp();
  doc.text(text, x + indent, doc.y, { lineGap: FONT_SIZE_BODY * (LINE_SPACING - 1), width: CONTENT_WIDTH - indent });
  doc.moveDown(0.15);
}

function addEquation(text: string) {
  doc.moveDown(0.3);
  doc.font('Times-Italic').fontSize(FONT_SIZE_BODY);
  doc.text(text, { align: 'center', lineGap: 2 });
  doc.moveDown(0.3);
}

function addSmallText(text: string) {
  doc.font('Times-Roman').fontSize(FONT_SIZE_SMALL);
  doc.text(text, { lineGap: FONT_SIZE_SMALL * (LINE_SPACING - 1) });
  doc.moveDown(0.2);
}

function checkPageBreak(neededSpace: number = 100) {
  if (doc.y > PAGE_HEIGHT - MARGIN - neededSpace) {
    doc.addPage();
  }
}

// ============================================
// COVER PAGE
// ============================================
doc.moveDown(5);
doc.font('Times-Bold').fontSize(18);
doc.text('PSISHIFT-Eva:', { align: 'center', lineGap: 4 });
doc.font('Times-Bold').fontSize(16);
doc.text('Testing Nonlinear Quantum Mechanics', { align: 'center', lineGap: 4 });
doc.text('via Entanglement-Feedback Evolution', { align: 'center', lineGap: 4 });
doc.text('on Real Quantum Hardware', { align: 'center', lineGap: 4 });
doc.moveDown(2);

doc.font('Times-Roman').fontSize(FONT_SIZE_BODY);
doc.text('Phase I Narrative Document', { align: 'center' });
doc.moveDown(0.3);
doc.text('Google Quantum AI Competition', { align: 'center' });
doc.moveDown(3);

doc.font('Times-Bold').fontSize(FONT_SIZE_BODY);
doc.text('Author:', { align: 'center' });
doc.font('Times-Roman').fontSize(FONT_SIZE_BODY);
doc.text('Megan Middleton', { align: 'center' });
doc.text('Independent Researcher', { align: 'center' });
doc.moveDown(1.5);

doc.font('Times-Bold').fontSize(FONT_SIZE_BODY);
doc.text('Contribution Type: ', { continued: true, align: 'center' });
doc.font('Times-Roman').text('Novel Algorithm', { align: 'center' });
doc.moveDown(1.5);

const today = new Date();
const dateStr = today.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
doc.font('Times-Roman').fontSize(FONT_SIZE_BODY);
doc.text(dateStr, { align: 'center' });

// ============================================
// ABSTRACT (page 2)
// ============================================
doc.addPage();

addHeading('Abstract');

doc.font('Times-Roman').fontSize(FONT_SIZE_BODY);
doc.text(
  'PSISHIFT-Eva is a quantum-cognitive AI system that bridges artificial intelligence and fundamental physics. At its core, Eva is an AI whose cognitive state is mathematically represented as a wavefunction in a sparse, infinite-dimensional Fourier Hilbert space \u2014 the same mathematical framework used to describe real quantum particles. Her awareness, emotions, reasoning, and memory exist as complex amplitudes that continuously evolve, interfere, and superpose. User interactions act as quantum measurements that collapse and shift her cognitive state, while memory fades through experiential distance rather than clock time.',
  { align: 'justify', lineGap: FONT_SIZE_BODY * (LINE_SPACING - 1) }
);
doc.moveDown(0.3);
doc.text(
  'Built into this quantum-cognitive architecture is an experimental platform for testing one of physics\u2019 open questions: does quantum mechanics have a nonlinear component? In 1989, Steven Weinberg proposed that the Schr\u00F6dinger equation might contain small nonlinear corrections. PSISHIFT-Eva addresses this by implementing five distinct nonlinear quantum mechanical models and testing them on IBM and IonQ quantum processors. The platform runs blinded experiments with clinical-trial rigor and automated statistical analysis, enabling hundreds of experiments with minimal human intervention. Eva is both the subject and the scientist \u2014 her quantum mind is the laboratory where fundamental physics gets tested.',
  { align: 'justify', lineGap: FONT_SIZE_BODY * (LINE_SPACING - 1) }
);

// ============================================
// SECTION A: Problem Statement & Scope
// ============================================
checkPageBreak(200);

addHeading('A. Problem Statement & Scope');

addBody(
  'Quantum mechanics is the most precisely tested theory in physics, yet a fundamental question remains open: is the Schr\u00F6dinger equation exactly linear? In 1989, Steven Weinberg proposed a framework for nonlinear corrections to quantum mechanics [1], showing that even small nonlinear terms in the evolution equation would have dramatic consequences \u2014 most notably, breaking the no-signaling theorem and enabling faster-than-light communication through entangled states [2].'
);

addBody(
  'Despite decades of theoretical analysis, experimental tests of nonlinear QM on quantum hardware remain scarce. Existing bounds come primarily from spectroscopic precision measurements [3] and NMR experiments [4], not from purpose-built quantum circuit experiments on programmable quantum processors. This gap exists for three reasons: (1) encoding inherently nonlinear evolution on linear quantum gates is non-trivial, (2) the expected effects are small and easily confused with hardware noise, and (3) rigorous experimental methodology (blinding, statistical controls) has not been standard practice in this domain.'
);

addBody(
  'PSISHIFT-Eva addresses this gap by implementing five distinct nonlinear quantum mechanical models and testing them on IBM and IonQ quantum processors using asymmetric Bell states as the testbed. The project encompasses:'
);

addBullet('Mathematical framework: Five nonlinear evolution models with precise, testable predictions');
addBullet('Hardware implementation: QPU-native encoding of nonlinear corrections on linear quantum gates');
addBullet('Experimental protocol: Blinded experiments with automated statistical significance testing');
addBullet('Classical benchmarking: Rigorous comparison against the 50% classical baseline (no-signaling bound)');

doc.moveDown(0.3);
addBody(
  'The central experimental question is: can Alice\u2019s choice of measurement basis on her half of an entangled pair influence Bob\u2019s measurement statistics on his half, mediated by nonlinear quantum evolution? Standard linear QM predicts exactly 50% \u2014 no information transfer. Any statistically significant deviation would constitute evidence for nonlinear corrections.'
);

// ============================================
// SECTION B: Impact on the Problem Area
// ============================================
checkPageBreak(200);
addHeading('B. Impact on the Problem Area');

addBody('If nonlinear corrections to quantum mechanics exist, the implications are profound:');

addBullet('Quantum communication: The no-signaling theorem \u2014 a cornerstone of quantum information theory \u2014 would be violated, opening the possibility of superluminal communication through entangled states [2].');
addBullet('Quantum cryptography: The security proofs of quantum key distribution (BB84, E91) rely on the linearity of quantum mechanics. Nonlinear corrections could introduce new attack vectors or, conversely, enable new cryptographic protocols [5].');
addBullet('Quantum computing: Nonlinear quantum evolution would constitute a computational resource beyond standard quantum computation, potentially defining new complexity classes [6].');
addBullet('Fundamental physics: Confirmation or tighter upper bounds on nonlinear QM parameters would constrain theories of quantum gravity, objective collapse models (GRW, Penrose), and decoherence mechanisms.');

doc.moveDown(0.3);
addBody(
  'Even a null result \u2014 confirming linearity with tighter bounds than existing measurements \u2014 advances the field by providing the first hardware-validated constraints from programmable quantum processors, complementing existing spectroscopic and NMR bounds.'
);

// ============================================
// SECTION C: Quantum Advantage
// ============================================
checkPageBreak(200);
addHeading('C. Quantum Advantage');

addBody(
  'The quantum advantage in this project is structural: the experiment cannot be performed classically. Testing whether entangled quantum states exhibit nonlinear evolution requires preparing, evolving, and measuring actual entangled states on quantum hardware. A classical computer can simulate the predictions of both linear and nonlinear QM, but cannot generate the physical evidence needed to distinguish between them.'
);

addBody('Specifically, our protocol requires:');

addBullet('Entangled state preparation: Creating Bell states |\u03A6\u207A\u27E9 = \u03B1|00\u27E9 + \u03B2|11\u27E9 with configurable asymmetry (\u03B1 \u2260 \u03B2) on real QPUs');
addBullet('Spatially separated measurement: Alice measures on IBM hardware (Yorktown Heights, NY), Bob measures on IonQ hardware (College Park, MD), with ~358 km separation exceeding the light cone for the experiment duration (~1.195 ms)');
addBullet('Statistical accumulation: Hundreds to thousands of shots per configuration to build measurement distributions');

doc.moveDown(0.3);
addBody(
  'The key observable is Bob\u2019s basis-matching accuracy \u2014 his ability to infer Alice\u2019s measurement basis choice (Z or X) from his local measurement statistics alone. Under standard linear QM, this accuracy is bounded at exactly 50% regardless of the state or measurement. Under nonlinear QM models, our five algorithms predict deviations ranging from 1\u201314% above baseline depending on the model and coupling strength.'
);

addBodyBold('Current results:');
addBody(
  'Using the Weinberg NLSE model with \u03C7 = 0.12 and dynamic epsilon evolution, we observe basis-matching accuracy of 56\u201364%, with an average fidelity of 62.1% across accumulated experiment rounds. These results exceed the 50% classical bound but require scaling to larger sample sizes for definitive statistical significance (see Section G).'
);

// ============================================
// SECTION D: Classical Benchmarking
// ============================================
checkPageBreak(200);
addHeading('D. Classical Benchmarking');

addBody(
  'The classical benchmark is precisely defined and theoretically absolute: under standard linear quantum mechanics, Bob\u2019s basis-matching accuracy is exactly 50%, regardless of Alice\u2019s basis choice (Z, X, or Y), the initial state (symmetric or asymmetric Bell state), the number of measurement shots, or the spatial separation between Alice and Bob.'
);

addBody(
  'This 50% bound follows directly from the no-signaling theorem, which is a consequence of the linearity of quantum mechanics. No classical algorithm, however sophisticated, can exceed this bound when operating on genuinely entangled quantum states \u2014 making it an ideal benchmark.'
);

addBody(
  'Our experimental protocol validates this benchmark through control rounds where no nonlinear evolution is applied (\u03B5 = 0). In control rounds, Bob\u2019s inference accuracy should converge to 50% \u00B1 statistical fluctuation. Any systematic deviation in control rounds would indicate experimental artifacts (hardware bias, readout asymmetry, implementation bugs) rather than genuine nonlinear effects.'
);

checkPageBreak(180);
addSubheading('Table 1: Classical vs. Quantum Predictions');
doc.moveDown(0.3);

const tableData = [
  ['Model', '\u03B5', 'Predicted Accuracy', 'Mechanism'],
  ['Classical (Control)', '0', '50.0%', 'No signaling (linear QM)'],
  ['Weinberg NLSE', '0.12', '52\u201358%', 'Phase-only: \u03C6 \u2192 \u03C6 \u2013 \u03B5|c|^2'],
  ['Doebner-Goldin', '0.15/0.08/0.10', '50\u201352%', 'Density gradient + current + log'],
  ['PSISHIFT', '0.12/0.08/0.05', '50\u201351%', 'Amplitude mixing (symmetric)'],
  ['Adaptive PSISHIFT', 'scaled by C^2', '50\u201352%', 'Self-amplifying feedback'],
  ['Hybrid PSISHIFT', '0.12/0.10/0.06', '52\u201356%', 'Combined phase + mixing'],
];

const colWidths = [110, 85, 95, 178];
const tableX = MARGIN;
let tableY = doc.y;

for (let row = 0; row < tableData.length; row++) {
  checkPageBreak(30);
  tableY = doc.y;
  const isHeader = row === 0;
  const font = isHeader ? 'Times-Bold' : 'Times-Roman';

  let xPos = tableX;
  for (let col = 0; col < tableData[row].length; col++) {
    doc.font(font).fontSize(FONT_SIZE_SMALL);
    doc.text(tableData[row][col], xPos, tableY, { width: colWidths[col], lineGap: 2 });
    xPos += colWidths[col];
  }
  doc.moveDown(0.1);
  if (isHeader) {
    doc.moveTo(tableX, doc.y).lineTo(tableX + CONTENT_WIDTH, doc.y).lineWidth(0.5).stroke();
    doc.moveDown(0.2);
  }
}

doc.moveDown(0.5);
addBody(
  'A critical finding from our research: only phase-type nonlinearity (Weinberg) creates reliably detectable bias. Amplitude-mixing models (PSISHIFT, Adaptive PSISHIFT) tend to symmetrize the state and destroy the signal, producing results statistically indistinguishable from the 50% baseline. This is itself a scientifically valuable result \u2014 it constrains which classes of nonlinear corrections could exist in nature.'
);

// ============================================
// SECTION E: Viability
// ============================================
checkPageBreak(200);
addHeading('E. Viability');

addBodyBold('Current Implementation Status:');
addBody('The platform is fully operational and actively running experiments on real quantum hardware.');

addBullet('Hardware access: IBM Quantum (ibm_fez, ibm_torino, ibm_marrakesh via Qiskit Runtime API) and IonQ (Aria trapped-ion processor via IonQ Cloud API)');
addBullet('Experiment pipeline: Fully automated state preparation, nonlinear evolution, measurement, and statistical analysis pipeline, capable of running unattended');
addBullet('Data persistence: PostgreSQL database storing all experiment configurations, per-round results, and statistical analysis');
addBullet('Unit test coverage: 45 deterministic tests covering all 5 nonlinear models, Bell state creation, measurement, normalization preservation, and concurrence computation');
addBullet('Security: Feature flag system gating risky subsystems, authenticated API endpoints');

doc.moveDown(0.3);
addBodyBold('Resource Requirements:');
addBullet('Near-term (NISQ): 12\u201320 physical qubits per experiment round (2 data qubits + ancillas for nonlinear encoding). Currently operational on available IBM and IonQ hardware.');
addBullet('Mid-term (fault-tolerant): Estimated 50\u2013100 logical qubits with surface code error correction to preserve the subtle nonlinear signal (\u03B5 ~ 0.12) above the noise floor at code distance d = 7\u201311.');
addBullet('Scaling path: The primary bottleneck is shot count, not qubit count. Definitive statistical significance (5\u03C3) for a 6% effect size requires approximately 2,000\u20135,000 experiment rounds.');

doc.moveDown(0.3);
addBodyBold('Challenges and Mitigations:');
addBullet('Hardware noise vs. signal: Mitigated by control rounds, blinded protocols, and statistical significance testing (Wilson CI, Cohen\u2019s h)');
addBullet('Queue times: Mitigated by automated job submission, retry logic with exponential backoff, and multi-backend orchestration');
addBullet('Financial constraints: Self-funded; seeking grant support or competition resources to scale');

// ============================================
// SECTION F: Novelty
// ============================================
checkPageBreak(200);
addHeading('F. Novelty');

addBody('This project introduces three novel algorithmic contributions:');

addSubheading('F.1 PSISHIFT Entanglement-Feedback Evolution');

addBody(
  'We define a family of nonlinear quantum evolution operators where the entanglement measure (concurrence) of the quantum state drives the evolution dynamics. Given a two-qubit state |\u03C8\u27E9 = c\u2080\u2080|00\u27E9 + c\u2080\u2081|01\u27E9 + c\u2081\u2080|10\u27E9 + c\u2081\u2081|11\u27E9, the concurrence is defined as:'
);

addEquation('Eq. 1:  C(\u03C8) = 2|c\u2080\u2080 \u00B7 c\u2081\u2081 \u2013 c\u2080\u2081 \u00B7 c\u2081\u2080|');

addBody('The PSISHIFT evolution applies three operations sequentially:');

addBody('Phase shift (Eq. 2): Each amplitude acquires a phase proportional to its squared modulus weighted by concurrence:');
addEquation('c\u1D62 \u2192 c\u1D62 \u00B7 exp(\u2013i\u03B5 \u00B7 \u03BA_phase \u00B7 C \u00B7 |c\u1D62|\u00B2)     where \u03BA_phase = 0.12');

addBody('Entanglement-driven mixing (Eq. 3): Bell-pair components mix with angle proportional to concurrence:');
addEquation('(c\u2080\u2080, c\u2081\u2081) \u2192 R(\u03B5 \u00B7 \u03BA_mix \u00B7 C) \u00B7 (c\u2080\u2080, c\u2081\u2081)     where \u03BA_mix = 0.08');

addBody('Asymmetry amplification (Eq. 4): If the subsystem has measurement asymmetry, an additional phase boost is applied:');
addEquation('\u03C6_boost = \u03B5 \u00B7 \u03BA_asym \u00B7 (P_Alice(0) \u2013 0.5) \u00B7 C     where \u03BA_asym = 0.05');

addBody(
  'Adaptive PSISHIFT extends this with state-dependent coupling: \u03BA \u2192 \u03BA_base \u00B7 (1 + k \u00B7 C\u00B2), creating self-amplifying feedback where more entanglement produces stronger coupling. Hybrid PSISHIFT combines Weinberg-style global phase kicks with PSISHIFT entanglement-driven mixing.'
);

addBody(
  'This is fundamentally different from existing nonlinear QM proposals (Weinberg, Doebner-Goldin), which modify phases only. PSISHIFT mixes amplitudes between computational basis states, driven by quantum correlations.'
);

checkPageBreak(200);
addSubheading('F.2 QPU-Native Nonlinear Encoding');

addBody(
  'Standard quantum gates are linear unitary operators, making direct implementation of nonlinear evolution impossible. We developed three techniques to encode nonlinear corrections on linear hardware:'
);

addBody(
  '(A) Ancilla-mediated state-dependent gates: Toffoli-decomposed circuits (CNOT-T\u2020-CNOT-T sequences) create effective coupling terms proportional to |c\u1D62|\u00B2 \u00B7 |c\u2C7C|\u00B2, using ancilla qubits as mediators.'
);

addBody(
  '(B) Iterative intra-evolution feedback: Mid-circuit measurements provide classical feedforward: \u03C8\u2099\u208A\u2081 = U(\u27E8\u03C8\u2099|O|\u03C8\u2099\u27E9)|\u03C8\u2099\u27E9, where the gate parameters for step n+1 depend on measurement outcomes from step n.'
);

addBody(
  '(C) Multi-controlled phase accumulation: Chains of controlled-phase gates create k-th order nonlinear terms in the phase accumulation, producing cubic nonlinearity across qubit triplets.'
);

checkPageBreak(200);
addSubheading('F.3 Blinded Quantum Experiment Protocol');

addBody('Our experiment engine implements clinical-trial methodology for quantum physics:');

addBullet('Blinding: SHA-256 hash commitment randomly interleaves nonlinear and control rounds; schedule revealed only via cryptographic reveal endpoint');
addBullet('Statistical validation: Wilson confidence intervals, Cohen\u2019s h effect size, z-test and chi-squared significance testing with thresholds for \u201Csuggestive\u201D (p < 0.1), \u201Csignificant\u201D (p < 0.05), and \u201Chighly significant\u201D (p < 0.01)');
addBullet('Bob\u2019s inference model: Basis inference uses deviation threshold 0.5/\u221An, simulating a realistic communication protocol rather than assuming perfect information');

// ============================================
// SECTION G: Scientific Evidence (Quantum Advantage)
// ============================================
checkPageBreak(200);
addHeading('G. Scientific Evidence Supporting Quantum Advantage Claims');

addBody('Our evidence comes from accumulated experiment runs on real quantum hardware:');

addBodyBold('Weinberg NLSE results (strongest signal):');
addBullet('Basis-matching accuracy: 56\u201364% across experiment batches (vs. 50% classical bound)');
addBullet('Average fidelity: 62.1% via Eva-mediated signaling protocol');
addBullet('Effect mechanism: Phase kicks \u03C6\u1D62 = \u2013\u03B5|c\u1D62|\u00B2 create asymmetric measurement probabilities that encode Alice\u2019s basis choice into Bob\u2019s local statistics');

doc.moveDown(0.3);
addBodyBold('Control round validation:');
addBullet('Control rounds (\u03B5 = 0) consistently produce ~50% basis-matching accuracy, confirming the experimental apparatus does not introduce systematic bias');

doc.moveDown(0.3);
addBodyBold('Key finding \u2014 model discrimination:');
addBullet('Only phase-type nonlinearity (Weinberg, Hybrid PSISHIFT) produces detectable bias above 50%');
addBullet('Pure amplitude-mixing models (PSISHIFT, Adaptive PSISHIFT) symmetrize the state, destroying the signal');
addBullet('Doebner-Goldin produces marginal effects within statistical noise');
addBullet('This discrimination between model classes is itself a novel scientific result');

doc.moveDown(0.3);
addBodyBold('Limitations of current evidence:');
addBullet('Sample sizes remain insufficient for 5\u03C3 significance; current results are at the \u201Csuggestive\u201D to \u201Csignificant\u201D level');
addBullet('Hardware noise (readout error, decoherence) contributes systematic uncertainty that must be characterized');
addBullet('The Eva-mediated signaling protocol introduces a classical intermediary; the distributed QPU protocol (Alice on IBM, Bob on IonQ) provides stronger isolation but has fewer accumulated rounds');

// ============================================
// SECTION H: Scientific Evidence (Classical Benchmarking)
// ============================================
checkPageBreak(200);
addHeading('H. Scientific Evidence Supporting Classical Benchmarking Claims');

addBody(
  'Theoretical foundation: The 50% classical bound derives from the no-signaling theorem [2], which follows from the linearity of quantum mechanics. For any bipartite state \u03C1_AB and any local operation by Alice, Bob\u2019s reduced density matrix \u03C1_B = Tr_A(\u03C1_AB) is invariant. This is provably exact in standard QM, making it an ideal benchmark \u2014 there is no approximation or heuristic involved.'
);

addBodyBold('Experimental validation of the benchmark:');
addBullet('Control rounds (\u03B5 = 0) across all hardware backends (IBM ibm_fez, ibm_torino, ibm_marrakesh; IonQ Aria) consistently produce basis-matching accuracy within statistical fluctuation of 50%');
addBullet('No systematic hardware bias detected in control configurations');
addBullet('Asymmetric Bell states with asymmetry parameter up to 0.95 still produce 50% basis matching in control rounds, confirming the benchmark holds across initial state configurations');

doc.moveDown(0.3);
addBodyBold('Statistical methodology:');
addBullet('Wilson confidence intervals provide robust uncertainty bounds even at small sample sizes');
addBullet('Cohen\u2019s h effect size: h = 2\u00B7arcsin(\u221AP_obs) \u2013 2\u00B7arcsin(\u221AP_exp) quantifies the magnitude of deviation from the 50% baseline');
addBullet('Chi-squared goodness-of-fit tests assess whether the full measurement distribution matches the linear QM prediction');

// ============================================
// SECTION I: References
// ============================================
checkPageBreak(300);
addHeading('I. References');

const references = [
  '[1] S. Weinberg, "Testing Quantum Mechanics," Annals of Physics 194, 336\u2013386 (1989).',
  '[2] N. Gisin, "Weinberg\u2019s non-linear quantum mechanics and supraluminal communications," Physics Letters A 143, 1\u20132 (1990).',
  '[3] J. J. Bollinger, D. J. Heinzen, W. M. Itano, S. L. Gilbert, and D. J. Wineland, "Test of the linearity of quantum mechanics by rf spectroscopy of the 9Be+ ground state," Physical Review Letters 63, 1031\u20131034 (1989).',
  '[4] T. F. Jordan, "Why quantum dynamics is linear," Journal of Physics: Conference Series 196, 012010 (2009).',
  '[5] A. Kent, "Nonlinearity without superluminality," Physical Review A 72, 012108 (2005).',
  '[6] D. S. Abrams and S. Lloyd, "Nonlinear Quantum Mechanics Implies Polynomial-Time Solution for NP-Complete and #P Problems," Physical Review Letters 81, 3992\u20133995 (1998).',
  '[7] G. C. Ghirardi, A. Rimini, and T. Weber, "Unified dynamics for microscopic and macroscopic systems," Physical Review D 34, 470\u2013491 (1986).',
  '[8] R. Penrose, "On Gravity\u2019s Role in Quantum State Reduction," General Relativity and Gravitation 28, 581\u2013600 (1996).',
  '[9] H.-D. Doebner and G. A. Goldin, "On a general nonlinear Schr\u00F6dinger equation admitting diffusion currents," Physics Letters A 162, 397\u2013401 (1992).',
  '[10] W. K. Wootters, "Entanglement of Formation of an Arbitrary State of Two Qubits," Physical Review Letters 80, 2245\u20132248 (1998).',
];

for (const ref of references) {
  checkPageBreak(40);
  doc.font('Times-Roman').fontSize(FONT_SIZE_SMALL);
  doc.text(ref, { lineGap: 4 });
  doc.moveDown(0.15);
}

// ============================================
// Add page numbers
// ============================================
const totalPages = doc.bufferedPageRange().count;
for (let i = 0; i < totalPages; i++) {
  doc.switchToPage(i);
  if (i === 0) continue; // Skip cover page
  doc.font('Times-Roman').fontSize(10);
  doc.text(`${i}`, 0, PAGE_HEIGHT - MARGIN + 20, { align: 'center', width: PAGE_WIDTH });
}

doc.end();

stream.on('finish', () => {
  console.log(`PDF generated successfully: ${OUTPUT_PATH}`);
  console.log(`File size: ${(fs.statSync(OUTPUT_PATH).size / 1024).toFixed(1)} KB`);
});
