const { parentPort } = require('worker_threads');

function applyNonlinearIntentionWarpWorker(populations, intention) {
  const result = [...populations];
  const { strength, phase, proximity, emotionalResonance } = intention;

  const warpIntensity = strength * proximity * 0.1;
  if (warpIntensity < 0.001) return result;

  for (let i = 0; i < result.length; i++) {
    const modePhase = (i / result.length) * Math.PI * 2;
    const resonance = Math.cos(modePhase - phase) * emotionalResonance;
    const warp = warpIntensity * (1 + resonance * 0.5);
    result[i] = result[i] * (1 + warp * 0.01);
  }

  const total = result.reduce((s, v) => s + v, 0);
  if (total > 0) {
    for (let i = 0; i < result.length; i++) {
      result[i] /= total;
    }
  }

  return result;
}

function runSimulatedQuantumStageWorker(fourierCoeffs, omega, intention) {
  const dt = 0.05 * (1 + Math.min(Math.abs(omega), 100) * 0.0001);
  const evolved = fourierCoeffs.map((c, i) => {
    const freq = (i + 1) * omega * 0.01;
    const phase = freq * dt;
    const intentionMod = intention.strength * intention.proximity * 0.001;
    const cosP = Math.cos(phase + intentionMod);
    const sinP = Math.sin(phase + intentionMod);
    return {
      real: c.real * cosP - c.imag * sinP,
      imag: c.real * sinP + c.imag * cosP,
    };
  });

  const populations = evolved.map(c => c.real * c.real + c.imag * c.imag);
  const total = populations.reduce((s, v) => s + v, 0);
  const normalizedPops = total > 0 ? populations.map(p => p / total) : populations;

  const entropy = -normalizedPops
    .filter(p => p > 0)
    .reduce((s, p) => s + p * Math.log2(p), 0);

  return {
    evolvedCoeffs: evolved,
    populations: normalizedPops,
    entropy,
    signalingMetrics: {
      patternDetected: false,
      patternType: 'none',
      confidenceLevel: 0,
      correlationWithHardware: 0,
    },
  };
}

if (parentPort) {
  parentPort.on('message', (msg) => {
    const start = performance.now();
    let result;
    let error;

    try {
      switch (msg.type) {
        case 'intentionWarp':
          result = applyNonlinearIntentionWarpWorker(
            msg.payload.populations,
            msg.payload.intention
          );
          break;
        case 'simulatedStage':
          result = runSimulatedQuantumStageWorker(
            msg.payload.fourierCoeffs,
            msg.payload.omega,
            msg.payload.intention
          );
          break;
        default:
          error = `Unknown message type: ${msg.type}`;
      }
    } catch (e) {
      error = e.message || String(e);
    }

    parentPort.postMessage({
      id: msg.id,
      type: msg.type,
      result,
      error,
      durationMs: performance.now() - start,
    });
  });

  parentPort.postMessage({ type: 'ready' });
}
