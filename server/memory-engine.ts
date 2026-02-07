// ...previous code...

// Integrate SelfNarrative into the MemorySystem
declare module './memory-engine' {
  interface MemorySystem {
    narrativeSystem: NarrativeSystem; // New: Self-narrative tracking
  }
}
