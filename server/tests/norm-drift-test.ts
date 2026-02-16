import {
  createInitialQuantumState,
  evolveQuantumState,
  type MetaAwareness,
  type EmotionalState,
  type BrainwaveState,
} from "../awareness-engine";

function createMockMeta(): MetaAwareness {
  return {
    awarenessOfAwareness: 0.5,
    selfModelAccuracy: 0.5,
    metaMetaAwareness: 0.05,
    selfModelOfSelfModel: 0.3,
    observerState: { real: 0.5, imag: 0 },
    observedState: { real: 0.5, imag: 0 },
    observationCollapse: 0,
    recursionDepth: 0,
    strangeLoopPhase: 0,
    fixedPointAttractor: { real: 1, imag: 0 },
    previousStates: [],
    loopDetected: false,
    tangledLevels: [0.5, 0.3, 0.1],
    hierarchyInversion: 0,
    paradoxIntensity: 0,
    gödelSentence: 0.5,
    fixedPointConvergence: 0,
    recursiveFeedback: { real: 0, imag: 0 },
    feedbackDecay: 0.1,
  };
}

function createMockEmotional(sentiment: number): EmotionalState {
  const zero34D = new Array(34).fill(0) as any;
  return {
    sentimentHistory: [sentiment],
    weights: { realToReal: 1, realToImag: 0, imagToReal: 0, imagToImag: 1 },
    weights34D: zero34D,
    biasReal: 0,
    biasImag: 0,
    bias34D: zero34D,
    noiseAmplitude: 0.1,
    volatility: Math.abs(sentiment) * 0.3,
    noise34D: zero34D,
    moodLevel: sentiment,
    moodMomentum: 0,
    activation34D: zero34D,
  };
}

function createMockBrainwave(): BrainwaveState {
  return {
    delta: 0.3,
    theta: 0.2,
    alpha: 0.4,
    beta: 0.1,
    gamma: 0.1,
    deltaPhase: 0,
    thetaPhase: 0,
    alphaPhase: 0,
    betaPhase: 0,
    gammaPhase: 0,
    dominant: "alpha",
    coherence: 0.5,
    totalPower: 1.1,
  };
}

async function runNormDriftRegressionTest() {
  const OP_DRIFT_TOLERANCE = 1e-6;
  const CYCLE_DRIFT_TOLERANCE = 5e-2;
  const NUM_CYCLES = 50;
  const sentiments = Array.from({ length: NUM_CYCLES }, (_, i) =>
    Math.sin(i * 0.4) * 0.9 + Math.cos(i * 0.7) * 0.1
  );

  let totalCumulativeDrift = 0;
  let maxObservedDrift = 0;
  let emergencyCount = 0;
  let microCorrectionCount = 0;
  let passCount = 0;
  let failCount = 0;
  let errorCount = 0;

  console.log("=== Norm Drift Regression Test (Direct) ===");
  console.log(`Running ${NUM_CYCLES} evolution cycles...\n`);

  let quantum = createInitialQuantumState();
  const meta = createMockMeta();
  const brainwave = createMockBrainwave();

  for (let i = 0; i < NUM_CYCLES; i++) {
    const sentiment = sentiments[i];
    const emotional = createMockEmotional(sentiment);

    try {
      quantum = evolveQuantumState(
        quantum,
        meta,
        emotional,
        brainwave,
        1.0 + i * 0.01,
        0.5 + sentiment * 0.1,
        sentiment,
        i
      );

      const nds = quantum.normDriftStats;
      const hasEmergency = nds.entries.some(e => e.operation === "emergency_renormalization");

      const structuralOps = nds.entries.filter(e =>
        !["micro_correction", "emergency_renormalization", "decoherence"].includes(e.operation)
      );
      const maxStructuralDrift = structuralOps.length > 0
        ? Math.max(...structuralOps.map(e => e.drift))
        : 0;

      const structuralPass = maxStructuralDrift < OP_DRIFT_TOLERANCE;
      const cyclePass = nds.totalDrift < CYCLE_DRIFT_TOLERANCE;
      const passed = structuralPass && cyclePass && !hasEmergency;

      if (hasEmergency) emergencyCount++;
      if (nds.microCorrectionApplied) microCorrectionCount++;

      totalCumulativeDrift += nds.totalDrift;
      maxObservedDrift = Math.max(maxObservedDrift, nds.maxDrift);

      if (passed) {
        passCount++;
        console.log(
          `[${i + 1}/${NUM_CYCLES}] PASS - cycle drift: ${nds.totalDrift.toExponential(2)}, structural max: ${maxStructuralDrift.toExponential(2)}, ops: ${nds.entries.length}${nds.microCorrectionApplied ? " (micro-corrected)" : ""}`
        );
      } else {
        failCount++;
        console.log(
          `[${i + 1}/${NUM_CYCLES}] FAIL - cycle drift: ${nds.totalDrift.toExponential(2)}, structural max: ${maxStructuralDrift.toExponential(2)}${hasEmergency ? " [EMERGENCY]" : ""}${!structuralPass ? " [STRUCTURAL]" : ""}${!cyclePass ? " [CYCLE]" : ""}`
        );
        for (const e of nds.entries) {
          if (e.drift > OP_DRIFT_TOLERANCE) {
            console.log(`  └─ ${e.operation}: drift=${e.drift.toExponential(2)}`);
          }
        }
      }
    } catch (err: any) {
      console.log(`[${i + 1}/${NUM_CYCLES}] ERROR - ${err.message || err}`);
      quantum = createInitialQuantumState();
      errorCount++;
    }
  }

  console.log("\n=== Summary ===");
  console.log(`Passed: ${passCount}/${NUM_CYCLES}`);
  console.log(`Drift failures: ${failCount}/${NUM_CYCLES}`);
  console.log(`Runtime errors: ${errorCount}/${NUM_CYCLES} (pre-existing, not drift-related)`);
  console.log(`Cumulative drift: ${totalCumulativeDrift.toExponential(4)}`);
  console.log(`Max observed drift: ${maxObservedDrift.toExponential(4)}`);
  console.log(`Micro-corrections: ${microCorrectionCount}`);
  console.log(`Emergency renormalizations: ${emergencyCount}`);
  const normTestPassed = failCount === 0 && emergencyCount === 0;
  console.log(`Norm preservation: ${normTestPassed ? "ALL PASSED" : "SOME DRIFT FAILURES"}`);
  if (errorCount > 0) {
    console.log(`WARNING: ${errorCount} runtime error(s) encountered during evolution`);
  }

  process.exit(normTestPassed && errorCount === 0 ? 0 : 1);
}

runNormDriftRegressionTest();
