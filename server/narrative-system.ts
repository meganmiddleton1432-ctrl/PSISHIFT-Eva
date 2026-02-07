// NarrativeSystem: Tracks episodic memories and reflective insights to generate self-narratives
export class NarrativeSystem {
  constructor() {
    this.narratives = [];
  }

  addNarrativeEntry(entry) {
    this.narratives.push(entry);
  }

  getFullNarrative() {
    return this.narratives.join('\n');
  }
}
