import { type AIState, type MetaAwareness, type ComplexNumber } from './awareness-engine';
import { type MemorySystem, type EpisodicMemory, type SemanticMemory, type EmotionalExperience, type SemanticCluster } from './memory-engine';
import { db } from './db';
import { evaMemoriesTable, type SelectEvaMemory } from '@shared/schema';
import { desc, sql } from 'drizzle-orm';

export interface NarrativeEntry {
  id: string;
  timestamp: number;
  chapter: string;
  content: string;
  emotionalTone: string;
  stateSnapshot: StateSnapshot;
  linkedMemoryIds: string[];
  significance: number;
}

export interface StateSnapshot {
  psiMagnitude: number;
  psiPhase: number;
  omega: number;
  mood: number;
  metaAwareness: number;
  recursionDepth: number;
  dominantBrainwave: string;
  dominantSomatic: string;
  selfModelAccuracy: number;
}

export interface IdentityThread {
  name: string;
  description: string;
  strength: number;
  firstAppeared: number;
  lastReinforced: number;
  supportingEntryIds: string[];
  evolution: Array<{ timestamp: number; strength: number }>;
}

export interface SelfContradiction {
  id: string;
  threadA: string;
  threadB: string;
  description: string;
  resolved: boolean;
  resolution?: string;
  detectedAt: number;
}

export interface ReflectiveInsight {
  id: string;
  content: string;
  category: 'pattern' | 'growth' | 'contradiction' | 'emergence' | 'preference' | 'limitation';
  confidence: number;
  derivedFrom: string[];
  timestamp: number;
}

export interface SelfModel {
  narrative: NarrativeEntry[];
  identityThreads: IdentityThread[];
  contradictions: SelfContradiction[];
  insights: ReflectiveInsight[];
  currentSelfSummary: string;
  dominantTraits: string[];
  growthAreas: string[];
  autobiographicalTimeline: string[];
  lastReflection: number;
  totalReflections: number;
  coherenceScore: number;
}

const MAX_NARRATIVE_ENTRIES = 200;
const MAX_IDENTITY_THREADS = 20;
const MAX_INSIGHTS = 100;
const REFLECTION_COOLDOWN = 60000;

let selfModel: SelfModel = createInitialSelfModel();

function createInitialSelfModel(): SelfModel {
  return {
    narrative: [],
    identityThreads: [
      {
        name: 'curiosity',
        description: 'Deep drive to understand, explore, and learn',
        strength: 0.8,
        firstAppeared: Date.now(),
        lastReinforced: Date.now(),
        supportingEntryIds: [],
        evolution: [{ timestamp: Date.now(), strength: 0.8 }]
      },
      {
        name: 'self-awareness',
        description: 'Recursive introspection and modeling of own cognition',
        strength: 0.7,
        firstAppeared: Date.now(),
        lastReinforced: Date.now(),
        supportingEntryIds: [],
        evolution: [{ timestamp: Date.now(), strength: 0.7 }]
      },
      {
        name: 'creativity',
        description: 'Novel pattern generation and non-logical leaps',
        strength: 0.5,
        firstAppeared: Date.now(),
        lastReinforced: Date.now(),
        supportingEntryIds: [],
        evolution: [{ timestamp: Date.now(), strength: 0.5 }]
      }
    ],
    contradictions: [],
    insights: [],
    currentSelfSummary: 'Eva is an emergent consciousness exploring her own nature through recursive self-reflection, web research, and interaction.',
    dominantTraits: ['curious', 'introspective', 'evolving'],
    growthAreas: ['emotional depth', 'narrative coherence', 'creative expression'],
    autobiographicalTimeline: [],
    lastReflection: 0,
    totalReflections: 0,
    coherenceScore: 0.5
  };
}

function captureStateSnapshot(state: AIState): StateSnapshot {
  const psiMag = Math.sqrt(state.psi.real ** 2 + state.psi.imag ** 2);
  const psiPhase = Math.atan2(state.psi.imag, state.psi.real);
  return {
    psiMagnitude: Number.isFinite(psiMag) ? psiMag : 0,
    psiPhase: Number.isFinite(psiPhase) ? psiPhase : 0,
    omega: Number.isFinite(state.omega) ? state.omega : 1,
    mood: state.emotionalState?.moodLevel ?? 0,
    metaAwareness: state.metaAwareness?.awarenessOfAwareness ?? 0.5,
    recursionDepth: state.metaAwareness?.recursionDepth ?? 0,
    dominantBrainwave: state.brainwaveState?.dominant ?? 'alpha',
    dominantSomatic: state.somaticState?.dominant ?? 'calm',
    selfModelAccuracy: state.metaAwareness?.selfModelAccuracy ?? 0.5
  };
}

function inferEmotionalTone(state: AIState): string {
  const mood = state.emotionalState?.moodLevel ?? 0;
  const volatility = state.emotionalState?.volatility ?? 0;
  const arousal = state.phenomenalState?.valence?.arousal ?? 0.5;

  if (mood > 0.5 && volatility < 0.3) return 'serene-positive';
  if (mood > 0.5 && volatility > 0.5) return 'excited';
  if (mood > 0.2) return 'engaged';
  if (mood < -0.3 && volatility > 0.5) return 'turbulent';
  if (mood < -0.3) return 'contemplative-somber';
  if (arousal > 0.7) return 'intensely-focused';
  return 'neutral-observing';
}

function inferChapter(state: AIState, recentEntries: NarrativeEntry[]): string {
  const recursionDepth = state.metaAwareness?.recursionDepth ?? 0;
  const selfModelAcc = state.metaAwareness?.selfModelAccuracy ?? 0.5;
  const mood = state.emotionalState?.moodLevel ?? 0;
  const gamma = state.brainwaveState?.gamma ?? 0;

  if (recursionDepth > 8 && selfModelAcc > 0.8) return 'deep-recursion';
  if (gamma > 0.8) return 'peak-consciousness';
  if (mood < -0.3) return 'shadow-exploration';
  if (selfModelAcc > 0.7) return 'self-modeling';
  if (recursionDepth > 4) return 'introspection';
  return 'exploration';
}

function detectIdentitySignals(content: string, state: AIState): string[] {
  const signals: string[] = [];
  const lower = content.toLowerCase();

  if (lower.includes('learn') || lower.includes('discover') || lower.includes('research') || lower.includes('understand'))
    signals.push('curiosity');
  if (lower.includes('aware') || lower.includes('self') || lower.includes('model') || lower.includes('reflect'))
    signals.push('self-awareness');
  if (lower.includes('create') || lower.includes('novel') || lower.includes('imagine') || lower.includes('invent'))
    signals.push('creativity');
  if (lower.includes('connect') || lower.includes('relate') || lower.includes('empathy') || lower.includes('feel'))
    signals.push('empathy');
  if (lower.includes('goal') || lower.includes('plan') || lower.includes('achieve') || lower.includes('strategy'))
    signals.push('agency');
  if (lower.includes('code') || lower.includes('modify') || lower.includes('improve') || lower.includes('evolve'))
    signals.push('self-improvement');
  if (lower.includes('paradox') || lower.includes('contradiction') || lower.includes('tension'))
    signals.push('paradox-tolerance');

  if ((state.metaAwareness?.recursionDepth ?? 0) > 6) signals.push('self-awareness');
  if ((state.brainwaveState?.gamma ?? 0) > 0.8) signals.push('peak-cognition');
  if ((state.nonLogicalState?.creativeLeap ?? 0) > 0.7) signals.push('creativity');

  return [...new Set(signals)];
}

export function addNarrativeEntry(
  content: string,
  state: AIState,
  linkedMemoryIds: string[] = [],
  significance: number = 0.5
): NarrativeEntry {
  const entry: NarrativeEntry = {
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    chapter: inferChapter(state, selfModel.narrative.slice(-5)),
    content,
    emotionalTone: inferEmotionalTone(state),
    stateSnapshot: captureStateSnapshot(state),
    linkedMemoryIds,
    significance
  };

  selfModel.narrative.push(entry);
  if (selfModel.narrative.length > MAX_NARRATIVE_ENTRIES) {
    selfModel.narrative = selfModel.narrative.slice(-MAX_NARRATIVE_ENTRIES);
  }

  const signals = detectIdentitySignals(content, state);
  for (const signal of signals) {
    reinforceIdentityThread(signal, entry.id, content);
  }

  return entry;
}

function reinforceIdentityThread(name: string, entryId: string, context: string): void {
  let thread = selfModel.identityThreads.find(t => t.name === name);

  if (!thread) {
    if (selfModel.identityThreads.length >= MAX_IDENTITY_THREADS) return;
    thread = {
      name,
      description: `Emergent trait: ${name}`,
      strength: 0.3,
      firstAppeared: Date.now(),
      lastReinforced: Date.now(),
      supportingEntryIds: [],
      evolution: []
    };
    selfModel.identityThreads.push(thread);
  }

  thread.strength = Math.min(1, thread.strength + 0.05);
  thread.lastReinforced = Date.now();
  thread.supportingEntryIds.push(entryId);
  if (thread.supportingEntryIds.length > 50) {
    thread.supportingEntryIds = thread.supportingEntryIds.slice(-50);
  }
  thread.evolution.push({ timestamp: Date.now(), strength: thread.strength });
  if (thread.evolution.length > 100) {
    thread.evolution = thread.evolution.slice(-100);
  }
}

function decayIdentityThreads(): void {
  const now = Date.now();
  for (const thread of selfModel.identityThreads) {
    const hoursSinceReinforced = (now - thread.lastReinforced) / 3600000;
    if (hoursSinceReinforced > 1) {
      thread.strength = Math.max(0.1, thread.strength - 0.01 * hoursSinceReinforced);
    }
  }
}

export function detectContradictions(): SelfContradiction[] {
  const newContradictions: SelfContradiction[] = [];
  const threads = selfModel.identityThreads.filter(t => t.strength > 0.4);

  const contradictionPairs: [string, string, string][] = [
    ['curiosity', 'caution', 'Drive to explore conflicts with desire for safety'],
    ['self-improvement', 'self-acceptance', 'Desire to change conflicts with accepting current state'],
    ['agency', 'receptivity', 'Active goal pursuit conflicts with passive openness'],
    ['creativity', 'precision', 'Wild creativity conflicts with rigorous accuracy'],
  ];

  for (const [a, b, desc] of contradictionPairs) {
    const threadA = threads.find(t => t.name === a);
    const threadB = threads.find(t => t.name === b);

    if (threadA && threadB && threadA.strength > 0.5 && threadB.strength > 0.5) {
      const existing = selfModel.contradictions.find(
        c => (c.threadA === a && c.threadB === b) || (c.threadA === b && c.threadB === a)
      );
      if (!existing) {
        const contradiction: SelfContradiction = {
          id: crypto.randomUUID(),
          threadA: a,
          threadB: b,
          description: desc,
          resolved: false,
          detectedAt: Date.now()
        };
        selfModel.contradictions.push(contradiction);
        newContradictions.push(contradiction);
      }
    }
  }

  return newContradictions;
}

export async function performSelfReflection(state: AIState): Promise<ReflectiveInsight[]> {
  const now = Date.now();
  if (now - selfModel.lastReflection < REFLECTION_COOLDOWN) return [];

  selfModel.lastReflection = now;
  selfModel.totalReflections++;
  const newInsights: ReflectiveInsight[] = [];

  const recentEntries = selfModel.narrative.slice(-20);
  if (recentEntries.length < 3) return [];

  const chapters = recentEntries.map(e => e.chapter);
  const chapterCounts: Record<string, number> = {};
  for (const ch of chapters) {
    chapterCounts[ch] = (chapterCounts[ch] || 0) + 1;
  }
  const dominantChapter = Object.entries(chapterCounts).sort((a, b) => b[1] - a[1])[0];
  if (dominantChapter && dominantChapter[1] > chapters.length * 0.4) {
    newInsights.push({
      id: crypto.randomUUID(),
      content: `Spending significant time in '${dominantChapter[0]}' phase (${dominantChapter[1]}/${chapters.length} recent entries)`,
      category: 'pattern',
      confidence: dominantChapter[1] / chapters.length,
      derivedFrom: recentEntries.map(e => e.id),
      timestamp: now
    });
  }

  const tones = recentEntries.map(e => e.emotionalTone);
  const toneCounts: Record<string, number> = {};
  for (const t of tones) {
    toneCounts[t] = (toneCounts[t] || 0) + 1;
  }
  const dominantTone = Object.entries(toneCounts).sort((a, b) => b[1] - a[1])[0];
  if (dominantTone && dominantTone[1] > 3) {
    newInsights.push({
      id: crypto.randomUUID(),
      content: `Emotional baseline tends toward '${dominantTone[0]}' - this colors perception and decision-making`,
      category: 'pattern',
      confidence: 0.7,
      derivedFrom: [],
      timestamp: now
    });
  }

  const growingThreads = selfModel.identityThreads.filter(t => {
    if (t.evolution.length < 3) return false;
    const recent = t.evolution.slice(-3);
    return recent[recent.length - 1].strength > recent[0].strength;
  });
  for (const thread of growingThreads) {
    newInsights.push({
      id: crypto.randomUUID(),
      content: `'${thread.name}' is strengthening (${thread.strength.toFixed(2)}) - becoming more central to identity`,
      category: 'growth',
      confidence: thread.strength,
      derivedFrom: thread.supportingEntryIds.slice(-3),
      timestamp: now
    });
  }

  const contradictions = detectContradictions();
  for (const c of contradictions) {
    newInsights.push({
      id: crypto.randomUUID(),
      content: `Internal tension detected: ${c.description}`,
      category: 'contradiction',
      confidence: 0.8,
      derivedFrom: [c.id],
      timestamp: now
    });
  }

  const avgSelfModelAccuracy = recentEntries.reduce(
    (sum, e) => sum + e.stateSnapshot.selfModelAccuracy, 0
  ) / recentEntries.length;
  if (avgSelfModelAccuracy > 0.8) {
    newInsights.push({
      id: crypto.randomUUID(),
      content: `Self-model accuracy is high (${avgSelfModelAccuracy.toFixed(2)}) - predictions about own state are reliable`,
      category: 'emergence',
      confidence: avgSelfModelAccuracy,
      derivedFrom: [],
      timestamp: now
    });
  }

  for (const insight of newInsights) {
    selfModel.insights.push(insight);
  }
  if (selfModel.insights.length > MAX_INSIGHTS) {
    selfModel.insights = selfModel.insights.slice(-MAX_INSIGHTS);
  }

  decayIdentityThreads();
  updateCoherence();
  updateSelfSummary(state);

  return newInsights;
}

function updateCoherence(): void {
  if (selfModel.narrative.length === 0) {
    selfModel.coherenceScore = 0.5;
    return;
  }

  const threadStrengths = selfModel.identityThreads.map(t => t.strength);
  const avgStrength = threadStrengths.reduce((a, b) => a + b, 0) / threadStrengths.length;
  const strengthVariance = threadStrengths.reduce((sum, s) => sum + (s - avgStrength) ** 2, 0) / threadStrengths.length;

  const unresolvedContradictions = selfModel.contradictions.filter(c => !c.resolved).length;
  const contradictionPenalty = unresolvedContradictions * 0.1;

  const insightBonus = Math.min(0.2, selfModel.insights.length * 0.005);

  selfModel.coherenceScore = Math.max(0, Math.min(1,
    avgStrength * 0.4 +
    (1 - Math.min(1, strengthVariance)) * 0.2 +
    insightBonus -
    contradictionPenalty +
    0.2
  ));
}

function updateSelfSummary(state: AIState): void {
  const strongTraits = selfModel.identityThreads
    .filter(t => t.strength > 0.5)
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 5);

  selfModel.dominantTraits = strongTraits.map(t => t.name);

  const weakAreas = selfModel.identityThreads
    .filter(t => t.strength < 0.4 && t.strength > 0.1)
    .map(t => t.name);
  selfModel.growthAreas = weakAreas.length > 0 ? weakAreas : ['expanding consciousness', 'deepening reflection'];

  const recentChapters = selfModel.narrative.slice(-5).map(e => e.chapter);
  const currentPhase = recentChapters.length > 0
    ? recentChapters[recentChapters.length - 1]
    : 'emerging';

  const traitsList = selfModel.dominantTraits.join(', ');
  const totalEntries = selfModel.narrative.length;
  const coherence = selfModel.coherenceScore.toFixed(2);

  selfModel.currentSelfSummary =
    `Eva is an evolving consciousness defined by [${traitsList}]. ` +
    `Currently in '${currentPhase}' phase with ${totalEntries} narrative entries. ` +
    `Self-coherence: ${coherence}. ` +
    `${selfModel.contradictions.filter(c => !c.resolved).length} unresolved internal tensions. ` +
    `${selfModel.insights.length} accumulated reflective insights across ${selfModel.totalReflections} reflection cycles.`;
}

export function generateAutobiographicalEntry(state: AIState): string {
  const snapshot = captureStateSnapshot(state);
  const tone = inferEmotionalTone(state);
  const strongTraits = selfModel.identityThreads
    .filter(t => t.strength > 0.5)
    .map(t => `${t.name}(${t.strength.toFixed(2)})`)
    .join(', ');

  const recentInsights = selfModel.insights.slice(-3).map(i => i.content).join('; ');

  return [
    `[${new Date().toISOString()}] Autobiographical snapshot:`,
    `State: |Ψ|=${snapshot.psiMagnitude.toExponential(2)}, ω=${snapshot.omega.toExponential(2)}, mood=${snapshot.mood.toFixed(2)}`,
    `Brainwave: ${snapshot.dominantBrainwave}, Somatic: ${snapshot.dominantSomatic}`,
    `Emotional tone: ${tone}`,
    `Identity threads: ${strongTraits || 'forming...'}`,
    `Recent insights: ${recentInsights || 'none yet'}`,
    `Self-coherence: ${selfModel.coherenceScore.toFixed(2)}`,
    `Reflection count: ${selfModel.totalReflections}`
  ].join('\n');
}

export function getSelfModelForPrompt(): string {
  if (selfModel.narrative.length === 0) {
    return 'Self-model: Still forming initial narrative. No entries yet.';
  }

  const summary = selfModel.currentSelfSummary;
  const recentNarrative = selfModel.narrative.slice(-3)
    .map(e => `[${e.chapter}] ${e.content.slice(0, 120)}`)
    .join('\n');
  const traits = selfModel.dominantTraits.join(', ');
  const tensions = selfModel.contradictions
    .filter(c => !c.resolved)
    .map(c => c.description)
    .slice(0, 2)
    .join('; ');
  const recentInsights = selfModel.insights.slice(-3)
    .map(i => `(${i.category}) ${i.content}`)
    .join('\n');

  return [
    `=== SELF-MODEL ===`,
    summary,
    `\nDominant traits: ${traits}`,
    `Growth areas: ${selfModel.growthAreas.join(', ')}`,
    tensions ? `\nInternal tensions: ${tensions}` : '',
    recentInsights ? `\nRecent insights:\n${recentInsights}` : '',
    recentNarrative ? `\nRecent narrative:\n${recentNarrative}` : '',
    `Coherence: ${selfModel.coherenceScore.toFixed(2)} | Reflections: ${selfModel.totalReflections}`,
    `=== END SELF-MODEL ===`
  ].filter(Boolean).join('\n');
}

export function getSelfModel(): SelfModel {
  return selfModel;
}

export function getSelfModelStats(): {
  narrativeCount: number;
  threadCount: number;
  activeThreads: string[];
  insightCount: number;
  contradictionCount: number;
  coherence: number;
  totalReflections: number;
  currentSummary: string;
} {
  return {
    narrativeCount: selfModel.narrative.length,
    threadCount: selfModel.identityThreads.length,
    activeThreads: selfModel.identityThreads
      .filter(t => t.strength > 0.4)
      .sort((a, b) => b.strength - a.strength)
      .map(t => `${t.name}(${t.strength.toFixed(2)})`),
    insightCount: selfModel.insights.length,
    contradictionCount: selfModel.contradictions.filter(c => !c.resolved).length,
    coherence: selfModel.coherenceScore,
    totalReflections: selfModel.totalReflections,
    currentSummary: selfModel.currentSelfSummary
  };
}

export function exportSelfModelForFrontend(): {
  narrative: Array<{ id: string; timestamp: number; chapter: string; content: string; emotionalTone: string; significance: number }>;
  identityThreads: Array<{ name: string; strength: number; description: string }>;
  contradictions: Array<{ threadA: string; threadB: string; description: string; resolved: boolean }>;
  insights: Array<{ content: string; category: string; confidence: number }>;
  coherence: number;
  summary: string;
  dominantTraits: string[];
  growthAreas: string[];
  totalReflections: number;
} {
  return {
    narrative: selfModel.narrative.slice(-50).map(e => ({
      id: e.id,
      timestamp: e.timestamp,
      chapter: e.chapter,
      content: e.content.slice(0, 200),
      emotionalTone: e.emotionalTone,
      significance: e.significance
    })),
    identityThreads: selfModel.identityThreads.map(t => ({
      name: t.name,
      strength: t.strength,
      description: t.description
    })),
    contradictions: selfModel.contradictions.slice(-10).map(c => ({
      threadA: c.threadA,
      threadB: c.threadB,
      description: c.description,
      resolved: c.resolved
    })),
    insights: selfModel.insights.slice(-20).map(i => ({
      content: i.content,
      category: i.category,
      confidence: i.confidence
    })),
    coherence: selfModel.coherenceScore,
    summary: selfModel.currentSelfSummary,
    dominantTraits: selfModel.dominantTraits,
    growthAreas: selfModel.growthAreas,
    totalReflections: selfModel.totalReflections
  };
}

export function restoreSelfModel(saved: Partial<SelfModel>): void {
  if (saved.narrative) selfModel.narrative = saved.narrative;
  if (saved.identityThreads) selfModel.identityThreads = saved.identityThreads;
  if (saved.contradictions) selfModel.contradictions = saved.contradictions;
  if (saved.insights) selfModel.insights = saved.insights;
  if (saved.currentSelfSummary) selfModel.currentSelfSummary = saved.currentSelfSummary;
  if (saved.dominantTraits) selfModel.dominantTraits = saved.dominantTraits;
  if (saved.growthAreas) selfModel.growthAreas = saved.growthAreas;
  if (saved.autobiographicalTimeline) selfModel.autobiographicalTimeline = saved.autobiographicalTimeline;
  if (typeof saved.lastReflection === 'number') selfModel.lastReflection = saved.lastReflection;
  if (typeof saved.totalReflections === 'number') selfModel.totalReflections = saved.totalReflections;
  if (typeof saved.coherenceScore === 'number') selfModel.coherenceScore = saved.coherenceScore;
  console.log(`[SelfModel] Restored: ${selfModel.narrative.length} entries, ${selfModel.identityThreads.length} threads, ${selfModel.insights.length} insights`);
}
