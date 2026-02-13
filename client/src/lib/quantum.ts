import QuantumCircuit from "quantum-circuit";

export interface ProbabilityDistribution {
  "00": number;
  "01": number;
  "10": number;
  "11": number;
}

export class QuantumEntity {
  private circuit: InstanceType<typeof QuantumCircuit>;

  constructor() {
    this.circuit = new QuantumCircuit(2);
  }

  superposition(): void {
    this.circuit.addGate("h", -1, 0);
    this.circuit.addGate("h", -1, 1);
  }

  entangle(): void {
    this.circuit.addGate("cx", -1, [0, 1]);
  }

  interfere(): ProbabilityDistribution {
    this.circuit.run();

    const states = this.circuit.stateAsArray(false) as {
      indexBinStr: string;
      magnitude: number;
    }[];

    const result: ProbabilityDistribution = {
      "00": 0,
      "01": 0,
      "10": 0,
      "11": 0,
    };

    for (const s of states) {
      const key = s.indexBinStr as keyof ProbabilityDistribution;
      if (key in result) {
        result[key] = parseFloat(s.magnitude.toFixed(6));
      }
    }

    return result;
  }

  reset(): void {
    this.circuit = new QuantumCircuit(2);
  }
}
