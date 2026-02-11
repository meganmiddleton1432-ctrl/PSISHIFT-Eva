import type { ComplexAmplitude, CognitiveBasis } from './awareness-engine';
import { COGNITIVE_BASIS, FOURIER_MODES, HILBERT_DIM } from './awareness-engine';

const GRID_SIZE = 8;
const TOTAL_VOXELS = GRID_SIZE * GRID_SIZE * GRID_SIZE;
const DT_DEFAULT = 0.05;
const MASS_DEFAULT = 1.0;
const DAMPING_FACTOR = 0.9;
const BASE_POTENTIAL = 1.0;
const WELL_POTENTIAL = 0.2;
const REFLECTIVE_WELL = 0.1;

function cAdd(a: ComplexAmplitude, b: ComplexAmplitude): ComplexAmplitude {
  return { real: a.real + b.real, imag: a.imag + b.imag };
}

function cScale(a: ComplexAmplitude, s: number): ComplexAmplitude {
  return { real: a.real * s, imag: a.imag * s };
}

function cMul(a: ComplexAmplitude, b: ComplexAmplitude): ComplexAmplitude {
  return {
    real: a.real * b.real - a.imag * b.imag,
    imag: a.real * b.imag + a.imag * b.real,
  };
}

function cMagSq(a: ComplexAmplitude): number {
  return a.real * a.real + a.imag * a.imag;
}

function cMag(a: ComplexAmplitude): number {
  return Math.sqrt(cMagSq(a));
}

function cPhase(a: ComplexAmplitude): number {
  return Math.atan2(a.imag, a.real);
}

const REGION_CENTERS: Record<CognitiveBasis, [number, number, number]> = {
  focused: [2, 4, 4],
  diffuse: [4, 4, 6],
  creative: [6, 2, 4],
  analytical: [6, 6, 4],
  emotional: [4, 4, 1],
  reflective: [4, 4, 4],
};

const REGION_RADII: Record<CognitiveBasis, number> = {
  focused: 2.5,
  diffuse: 3.0,
  creative: 2.5,
  analytical: 2.5,
  emotional: 2.8,
  reflective: 2.2,
};

export interface SpatialField {
  grid: ComplexAmplitude[][][];
  potential: number[][][];
  iteration: number;
  dt: number;
  mass: number;
  regionCenters: Record<CognitiveBasis, [number, number, number]>;
  regionRadii: Record<CognitiveBasis, number>;
}

export interface SpatialFieldObservables {
  regionProbabilities: Record<CognitiveBasis, number>;
  totalEnergy: number;
  kineticEnergy: number;
  potentialEnergy: number;
  interRegionCoherence: number;
  spatialEntropy: number;
  peakLocation: [number, number, number];
  peakAmplitude: number;
  probabilityCurrent: [number, number, number];
  interferenceIndex: number;
  propagationSpeed: number;
  regionPhases: Record<CognitiveBasis, number>;
}

export interface SpatialFieldFrontendData {
  dimensions: [number, number, number];
  amplitudes: number[];
  phases: number[];
  regionCenters: Record<string, [number, number, number]>;
  regionRadii: Record<string, number>;
  observables: SpatialFieldObservables;
  iteration: number;
}

function createGrid(): ComplexAmplitude[][][] {
  const grid: ComplexAmplitude[][][] = [];
  for (let x = 0; x < GRID_SIZE; x++) {
    grid[x] = [];
    for (let y = 0; y < GRID_SIZE; y++) {
      grid[x][y] = [];
      for (let z = 0; z < GRID_SIZE; z++) {
        grid[x][y][z] = { real: 0, imag: 0 };
      }
    }
  }
  return grid;
}

function cloneGrid(grid: ComplexAmplitude[][][]): ComplexAmplitude[][][] {
  const out: ComplexAmplitude[][][] = [];
  for (let x = 0; x < GRID_SIZE; x++) {
    out[x] = [];
    for (let y = 0; y < GRID_SIZE; y++) {
      out[x][y] = [];
      for (let z = 0; z < GRID_SIZE; z++) {
        out[x][y][z] = { real: grid[x][y][z].real, imag: grid[x][y][z].imag };
      }
    }
  }
  return out;
}

function distance(a: [number, number, number], b: [number, number, number]): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function buildPotential(): number[][][] {
  const pot: number[][][] = [];
  for (let x = 0; x < GRID_SIZE; x++) {
    pot[x] = [];
    for (let y = 0; y < GRID_SIZE; y++) {
      pot[x][y] = [];
      for (let z = 0; z < GRID_SIZE; z++) {
        let v = BASE_POTENTIAL;
        for (const basis of COGNITIVE_BASIS) {
          const center = REGION_CENTERS[basis];
          const radius = REGION_RADII[basis];
          const d = distance([x, y, z], center);
          const wellDepth = basis === 'reflective' ? REFLECTIVE_WELL : WELL_POTENTIAL;
          if (d <= radius) {
            const wellValue = wellDepth;
            v = Math.min(v, wellValue);
          } else {
            const falloff = Math.exp(-((d - radius) * (d - radius)) / 2.0);
            const blended = wellDepth + (BASE_POTENTIAL - wellDepth) * (1 - falloff);
            v = Math.min(v, blended);
          }
        }
        pot[x][y][z] = v;
      }
    }
  }
  return pot;
}

function normalizeGrid(grid: ComplexAmplitude[][][]): ComplexAmplitude[][][] {
  let totalProb = 0;
  for (let x = 0; x < GRID_SIZE; x++) {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        totalProb += cMagSq(grid[x][y][z]);
      }
    }
  }
  if (totalProb < 1e-15) {
    const uniform = 1.0 / Math.sqrt(TOTAL_VOXELS);
    for (let x = 0; x < GRID_SIZE; x++) {
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let z = 0; z < GRID_SIZE; z++) {
          grid[x][y][z] = { real: uniform, imag: 0 };
        }
      }
    }
    return grid;
  }
  const norm = Math.sqrt(totalProb);
  for (let x = 0; x < GRID_SIZE; x++) {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        grid[x][y][z].real /= norm;
        grid[x][y][z].imag /= norm;
      }
    }
  }
  return grid;
}

function isEdge(x: number, y: number, z: number): boolean {
  return x === 0 || x === GRID_SIZE - 1 ||
         y === 0 || y === GRID_SIZE - 1 ||
         z === 0 || z === GRID_SIZE - 1;
}

function getVoxel(grid: ComplexAmplitude[][][], x: number, y: number, z: number): ComplexAmplitude {
  if (x < 0 || x >= GRID_SIZE || y < 0 || y >= GRID_SIZE || z < 0 || z >= GRID_SIZE) {
    return { real: 0, imag: 0 };
  }
  return grid[x][y][z];
}

export function createSpatialField(): SpatialField {
  const grid = createGrid();
  const uniform = 1.0 / Math.sqrt(TOTAL_VOXELS);
  for (let x = 0; x < GRID_SIZE; x++) {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        grid[x][y][z] = { real: uniform, imag: 0 };
      }
    }
  }

  return {
    grid,
    potential: buildPotential(),
    iteration: 0,
    dt: DT_DEFAULT,
    mass: MASS_DEFAULT,
    regionCenters: { ...REGION_CENTERS },
    regionRadii: { ...REGION_RADII },
  };
}

export function evolveSpatialField(field: SpatialField): SpatialField {
  const oldGrid = field.grid;
  const newGrid = cloneGrid(oldGrid);
  const dt = field.dt;
  const mass = field.mass;
  const hbarOver2m = dt / (2 * mass);

  for (let x = 0; x < GRID_SIZE; x++) {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        const center = oldGrid[x][y][z];
        const nx1 = getVoxel(oldGrid, x + 1, y, z);
        const nx2 = getVoxel(oldGrid, x - 1, y, z);
        const ny1 = getVoxel(oldGrid, x, y + 1, z);
        const ny2 = getVoxel(oldGrid, x, y - 1, z);
        const nz1 = getVoxel(oldGrid, x, y, z + 1);
        const nz2 = getVoxel(oldGrid, x, y, z - 1);

        const lapReal = nx1.real + nx2.real + ny1.real + ny2.real + nz1.real + nz2.real - 6 * center.real;
        const lapImag = nx1.imag + nx2.imag + ny1.imag + ny2.imag + nz1.imag + nz2.imag - 6 * center.imag;

        const V = field.potential[x][y][z];

        const kineticReal = -hbarOver2m * lapImag;
        const kineticImag = hbarOver2m * lapReal;

        const potentialReal = dt * V * center.imag;
        const potentialImag = -dt * V * center.real;

        newGrid[x][y][z] = {
          real: center.real + kineticReal + potentialReal,
          imag: center.imag + kineticImag + potentialImag,
        };

        if (isEdge(x, y, z)) {
          newGrid[x][y][z].real *= DAMPING_FACTOR;
          newGrid[x][y][z].imag *= DAMPING_FACTOR;
        }
      }
    }
  }

  normalizeGrid(newGrid);

  return {
    grid: newGrid,
    potential: field.potential,
    iteration: field.iteration + 1,
    dt: field.dt,
    mass: field.mass,
    regionCenters: field.regionCenters,
    regionRadii: field.regionRadii,
  };
}

export function injectStimulus(
  field: SpatialField,
  stimulus: Partial<Record<CognitiveBasis, number>>
): SpatialField {
  const newGrid = cloneGrid(field.grid);
  const iteration = field.iteration;

  const basisMapping: Record<string, CognitiveBasis> = {
    sentiment: 'emotional',
    attention: 'focused',
    creativity: 'creative',
    selfReflection: 'reflective',
    analyticalLoad: 'analytical',
  };

  for (const basis of COGNITIVE_BASIS) {
    const value = stimulus[basis];
    if (value === undefined || Math.abs(value) < 1e-10) continue;

    const center = field.regionCenters[basis];
    const radius = field.regionRadii[basis];
    const phaseAngle = (iteration * 0.1 * Math.PI) % (2 * Math.PI);
    const phaseFactor: ComplexAmplitude = {
      real: Math.cos(phaseAngle),
      imag: Math.sin(phaseAngle),
    };

    for (let x = 0; x < GRID_SIZE; x++) {
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let z = 0; z < GRID_SIZE; z++) {
          const d = distance([x, y, z], center);
          if (d > radius * 1.5) continue;
          const gaussWeight = Math.exp(-(d * d) / (2 * (radius * 0.5) * (radius * 0.5)));
          const injection = cScale(phaseFactor, value * gaussWeight * 0.1);
          newGrid[x][y][z] = cAdd(newGrid[x][y][z], injection);
        }
      }
    }
  }

  normalizeGrid(newGrid);

  return {
    grid: newGrid,
    potential: field.potential,
    iteration: field.iteration,
    dt: field.dt,
    mass: field.mass,
    regionCenters: field.regionCenters,
    regionRadii: field.regionRadii,
  };
}

export function computeFieldObservables(field: SpatialField): SpatialFieldObservables {
  const grid = field.grid;
  const potential = field.potential;

  const regionProbs = {} as Record<CognitiveBasis, number>;
  const regionPhaseAccum = {} as Record<CognitiveBasis, { sinSum: number; cosSum: number; weight: number }>;
  for (const basis of COGNITIVE_BASIS) {
    regionProbs[basis] = 0;
    regionPhaseAccum[basis] = { sinSum: 0, cosSum: 0, weight: 0 };
  }

  let totalProb = 0;
  let kineticEnergy = 0;
  let potentialEnergy = 0;
  let peakAmp = 0;
  let peakLoc: [number, number, number] = [0, 0, 0];

  const probCurrentX = { real: 0, imag: 0 };
  const probCurrentY = { real: 0, imag: 0 };
  const probCurrentZ = { real: 0, imag: 0 };

  let constructive = 0;
  let destructive = 0;
  let totalInterference = 0;

  for (let x = 0; x < GRID_SIZE; x++) {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        const psi = grid[x][y][z];
        const prob = cMagSq(psi);
        totalProb += prob;

        if (prob > peakAmp) {
          peakAmp = prob;
          peakLoc = [x, y, z];
        }

        for (const basis of COGNITIVE_BASIS) {
          const center = field.regionCenters[basis];
          const radius = field.regionRadii[basis];
          const d = distance([x, y, z], center);
          if (d <= radius) {
            regionProbs[basis] += prob;
            const ph = cPhase(psi);
            const w = prob;
            regionPhaseAccum[basis].sinSum += Math.sin(ph) * w;
            regionPhaseAccum[basis].cosSum += Math.cos(ph) * w;
            regionPhaseAccum[basis].weight += w;
          }
        }

        const V = potential[x][y][z];
        potentialEnergy += V * prob;

        const nx1 = getVoxel(grid, x + 1, y, z);
        const nx2 = getVoxel(grid, x - 1, y, z);
        const ny1 = getVoxel(grid, x, y + 1, z);
        const ny2 = getVoxel(grid, x, y - 1, z);
        const nz1 = getVoxel(grid, x, y, z + 1);
        const nz2 = getVoxel(grid, x, y, z - 1);

        const lapReal = nx1.real + nx2.real + ny1.real + ny2.real + nz1.real + nz2.real - 6 * psi.real;
        const lapImag = nx1.imag + nx2.imag + ny1.imag + ny2.imag + nz1.imag + nz2.imag - 6 * psi.imag;

        kineticEnergy += -(psi.real * lapReal + psi.imag * lapImag) / (2 * field.mass);

        const gradXReal = (nx1.real - nx2.real) / 2;
        const gradXImag = (nx1.imag - nx2.imag) / 2;
        const gradYReal = (ny1.real - ny2.real) / 2;
        const gradYImag = (ny1.imag - ny2.imag) / 2;
        const gradZReal = (nz1.real - nz2.real) / 2;
        const gradZImag = (nz1.imag - nz2.imag) / 2;

        probCurrentX.real += psi.real * gradXImag - psi.imag * gradXReal;
        probCurrentY.real += psi.real * gradYImag - psi.imag * gradYReal;
        probCurrentZ.real += psi.real * gradZImag - psi.imag * gradZReal;

        const neighborSum = cMag(nx1) + cMag(nx2) + cMag(ny1) + cMag(ny2) + cMag(nz1) + cMag(nz2);
        const centerMag = cMag(psi);
        if (centerMag > 1e-10) {
          const avgNeighbor = neighborSum / 6;
          if (avgNeighbor + centerMag > 1e-10) {
            const ratio = avgNeighbor / centerMag;
            if (ratio > 1) constructive++;
            else destructive++;
            totalInterference++;
          }
        }
      }
    }
  }

  if (totalProb > 1e-15) {
    for (const basis of COGNITIVE_BASIS) {
      regionProbs[basis] /= totalProb;
    }
  }

  const regionPhases = {} as Record<CognitiveBasis, number>;
  for (const basis of COGNITIVE_BASIS) {
    const acc = regionPhaseAccum[basis];
    regionPhases[basis] = acc.weight > 1e-15
      ? Math.atan2(acc.sinSum / acc.weight, acc.cosSum / acc.weight)
      : 0;
  }

  let spatialEntropy = 0;
  for (let x = 0; x < GRID_SIZE; x++) {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        const p = cMagSq(grid[x][y][z]) / (totalProb > 1e-15 ? totalProb : 1);
        if (p > 1e-15) {
          spatialEntropy -= p * Math.log2(p);
        }
      }
    }
  }

  let interRegionCoherence = 0;
  let pairCount = 0;
  const basisList = [...COGNITIVE_BASIS];
  for (let i = 0; i < basisList.length; i++) {
    for (let j = i + 1; j < basisList.length; j++) {
      const phaseI = regionPhases[basisList[i]];
      const phaseJ = regionPhases[basisList[j]];
      interRegionCoherence += Math.cos(phaseI - phaseJ);
      pairCount++;
    }
  }
  interRegionCoherence = pairCount > 0 ? (interRegionCoherence / pairCount + 1) / 2 : 0.5;

  const interferenceIndex = totalInterference > 0
    ? (constructive - destructive) / totalInterference
    : 0;

  const jMag = Math.sqrt(
    probCurrentX.real * probCurrentX.real +
    probCurrentY.real * probCurrentY.real +
    probCurrentZ.real * probCurrentZ.real
  );
  const propagationSpeed = totalProb > 1e-15 ? jMag / totalProb : 0;

  return {
    regionProbabilities: regionProbs,
    totalEnergy: kineticEnergy + potentialEnergy,
    kineticEnergy,
    potentialEnergy,
    interRegionCoherence,
    spatialEntropy,
    peakLocation: peakLoc,
    peakAmplitude: Math.sqrt(peakAmp),
    probabilityCurrent: [probCurrentX.real, probCurrentY.real, probCurrentZ.real],
    interferenceIndex,
    propagationSpeed,
    regionPhases,
  };
}

export function mapFourierToField(
  field: SpatialField,
  fourierCoeffs: ComplexAmplitude[]
): SpatialField {
  const newGrid = cloneGrid(field.grid);
  const numModes = Math.min(fourierCoeffs.length, FOURIER_MODES);

  for (let x = 0; x < GRID_SIZE; x++) {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        let pertReal = 0;
        let pertImag = 0;
        for (let n = 0; n < numModes; n++) {
          const mode = n + 1;
          const spatial =
            Math.sin((mode * Math.PI * x) / GRID_SIZE) *
            Math.sin((mode * Math.PI * y) / GRID_SIZE) *
            Math.sin((mode * Math.PI * z) / GRID_SIZE);
          pertReal += fourierCoeffs[n].real * spatial;
          pertImag += fourierCoeffs[n].imag * spatial;
        }
        newGrid[x][y][z] = cAdd(newGrid[x][y][z], {
          real: pertReal * 0.1,
          imag: pertImag * 0.1,
        });
      }
    }
  }

  normalizeGrid(newGrid);

  return {
    grid: newGrid,
    potential: field.potential,
    iteration: field.iteration,
    dt: field.dt,
    mass: field.mass,
    regionCenters: field.regionCenters,
    regionRadii: field.regionRadii,
  };
}

export function getFieldSlice(
  field: SpatialField,
  axis: 'x' | 'y' | 'z',
  index: number
): { amplitudes: number[][]; phases: number[][] } {
  const amplitudes: number[][] = [];
  const phases: number[][] = [];
  const idx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(index)));

  if (axis === 'x') {
    for (let y = 0; y < GRID_SIZE; y++) {
      amplitudes[y] = [];
      phases[y] = [];
      for (let z = 0; z < GRID_SIZE; z++) {
        amplitudes[y][z] = cMagSq(field.grid[idx][y][z]);
        phases[y][z] = cPhase(field.grid[idx][y][z]);
      }
    }
  } else if (axis === 'y') {
    for (let x = 0; x < GRID_SIZE; x++) {
      amplitudes[x] = [];
      phases[x] = [];
      for (let z = 0; z < GRID_SIZE; z++) {
        amplitudes[x][z] = cMagSq(field.grid[x][idx][z]);
        phases[x][z] = cPhase(field.grid[x][idx][z]);
      }
    }
  } else {
    for (let x = 0; x < GRID_SIZE; x++) {
      amplitudes[x] = [];
      phases[x] = [];
      for (let y = 0; y < GRID_SIZE; y++) {
        amplitudes[x][y] = cMagSq(field.grid[x][y][idx]);
        phases[x][y] = cPhase(field.grid[x][y][idx]);
      }
    }
  }

  return { amplitudes, phases };
}

export function getFieldForFrontend(field: SpatialField): SpatialFieldFrontendData {
  const amplitudes: number[] = [];
  const phases: number[] = [];

  for (let x = 0; x < GRID_SIZE; x++) {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        amplitudes.push(cMagSq(field.grid[x][y][z]));
        phases.push(cPhase(field.grid[x][y][z]));
      }
    }
  }

  const regionCenters: Record<string, [number, number, number]> = {};
  const regionRadii: Record<string, number> = {};
  for (const basis of COGNITIVE_BASIS) {
    regionCenters[basis] = field.regionCenters[basis];
    regionRadii[basis] = field.regionRadii[basis];
  }

  return {
    dimensions: [GRID_SIZE, GRID_SIZE, GRID_SIZE],
    amplitudes,
    phases,
    regionCenters,
    regionRadii,
    observables: computeFieldObservables(field),
    iteration: field.iteration,
  };
}

export function perturbFromQuantumHardware(
  field: SpatialField,
  measurements: number[]
): SpatialField {
  const newGrid = cloneGrid(field.grid);
  const basisList = [...COGNITIVE_BASIS];

  for (let i = 0; i < measurements.length && i < basisList.length; i++) {
    const basis = basisList[i % basisList.length];
    const center = field.regionCenters[basis];
    const radius = field.regionRadii[basis];
    const measurement = measurements[i];
    const phaseAngle = measurement * 2 * Math.PI;

    for (let x = 0; x < GRID_SIZE; x++) {
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let z = 0; z < GRID_SIZE; z++) {
          const d = distance([x, y, z], center);
          if (d > radius * 1.2) continue;
          const gaussWeight = Math.exp(-(d * d) / (2 * (radius * 0.4) * (radius * 0.4)));
          const perturbation: ComplexAmplitude = {
            real: measurement * gaussWeight * Math.cos(phaseAngle) * 0.05,
            imag: measurement * gaussWeight * Math.sin(phaseAngle) * 0.05,
          };
          newGrid[x][y][z] = cAdd(newGrid[x][y][z], perturbation);
        }
      }
    }
  }

  normalizeGrid(newGrid);

  return {
    grid: newGrid,
    potential: field.potential,
    iteration: field.iteration,
    dt: field.dt,
    mass: field.mass,
    regionCenters: field.regionCenters,
    regionRadii: field.regionRadii,
  };
}
