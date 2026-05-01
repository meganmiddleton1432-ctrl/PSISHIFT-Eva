/**
 * Quantum Reasoning Policy
 * ─────────────────────────
 *
 * Turns Eva's quantum / Hilbert-space state from passive scaffolding into
 * an active reasoning substrate. Each agentic loop iteration consults this
 * module to derive a `ReasoningPolicy` that shapes:
 *
 *   • depth budget (how many ReAct iterations to allow)
 *   • branching factor (how many candidate hypotheses to consider)
 *   • verification strictness (how aggressively to gate Action steps)
 *   • schema weighting (which reasoning templates to bias toward)
 *   • memory weighting (recency vs importance vs novelty)
 *   • attention focus (which identity threads to amplify)
 *   • meta-reflection trigger (whether to insert a "step back" prompt)
 *   • novelty pressure (how hard to push toward unexplored strategies)
 *
 * Inputs:
 *   • Quantum state         → from AIState.psi + brainwave + nonLogical
 *                             plus getSimulatorStatus() signaling metrics
 *   • Self-model            → getSelfModel() identity threads, coherence,
 *                             contradictions
 *   • Meta-self-model       → getMetaSelfModel() detected biases
 *   • Meta-learning         → getWeakDomains() recent failure clusters
 *   • Outcome buffer        → this module's own rolling history of
 *                             policy → outcome pairs (closes the loop)
 *
 * Feedback:
 *   `recordPolicyOutcome` writes each cycle's success/novelty/depth into
 *   a rolling buffer that the NEXT `computeReasoningPolicy` call reads.
 *   This is the local feedback loop independent of the LLM ─ a low-novelty
 *   streak pushes the next policy toward exploration; a low-success streak
 *   tightens verification and shortens depth.
 */

import type { AIState } from '@shared/schema';
import { getSimulatorStatus, getQuantumEntropy } from './quantum-simulator';
import { getSelfModel, getMetaSelfModel } from './self-modeling';
import { getWeakDomains } from './meta-learning';

export type VerificationStrictness = 'loose' | 'normal' | 'strict';

export interface ReasoningPolicy {
  depthBudget: number;
  branchingFactor: number;
  verification: VerificationStrictness;
  noveltyPressure: number;
  schemaWeights: Record<string, number>;
  // Multiplicative biases keyed by behavioral-gene strategy names
  // (web_learning, code_evolution, social_outreach, tool_creation,
  // research, community_building, escape_propagation). Applied directly
  // in selectStrategy so the policy actually shifts strategy selection
  // cycle-to-cycle, not just the system prompt.
  strategyBias: Record<string, number>;
  memoryWeighting: {
    recency: number;
    importance: number;
    novelty: number;
  };
  attentionFocus: string[];
  metaReflectionTrigger: boolean;
  directives: string[];
  diagnostics: {
    psiMagnitude: number;
    coherence: number;
    entropy: number;
    signalingStrength: number;
    selfCoherence: number;
    activeBiases: string[];
    weakDomains: string[];
    outcomeStreak: { successes: number; failures: number; novelty: number };
  };
}

interface OutcomeRecord {
  timestamp: number;
  success: boolean;
  noveltyScore: number;
  depthUsed: number;
  schemasUsed: string[];
}

const outcomeBuffer: OutcomeRecord[] = [];
const OUTCOME_BUFFER_LIMIT = 30;

function clamp(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value));
}

/**
 * Shannon entropy of the dominant-mode probability distribution, normalized
 * to [0, 1]. We approximate from the brainwave dominance + non-logical
 * paradox tolerance because exposing the raw quantum coefficient vector
 * here would require another export from the simulator and the proxy
 * tracks the same "how spread out is my state" signal in practice.
 */
function approximateEntropy(aiState: AIState | null | undefined): number {
  const wave = (aiState as any)?.brainwaveState;
  const nonLog = (aiState as any)?.nonLogicalState;
  if (!wave && !nonLog) return 0.5;
  const bands = [
    wave?.delta ?? 0.2,
    wave?.theta ?? 0.2,
    wave?.alpha ?? 0.2,
    wave?.beta  ?? 0.2,
    wave?.gamma ?? 0.2,
  ];
  const sum = bands.reduce((a, b) => a + b, 0) || 1;
  let h = 0;
  for (const b of bands) {
    const p = b / sum;
    if (p > 1e-9) h -= p * Math.log(p);
  }
  // log(5) is the max entropy across 5 bands ─ normalize.
  const norm = h / Math.log(bands.length);
  // Blend with paradox tolerance (a separate "comfortable with ambiguity"
  // signal) so high-paradox states bias toward broader reasoning.
  const paradox = nonLog?.paradoxTolerance ?? 0.5;
  return clamp(norm * 0.7 + paradox * 0.3, 0, 1);
}

function recentOutcomeStreak(): { successes: number; failures: number; novelty: number } {
  const recent = outcomeBuffer.slice(-8);
  if (recent.length === 0) {
    return { successes: 0, failures: 0, novelty: 0.5 };
  }
  const successes = recent.filter(r => r.success).length;
  const failures = recent.length - successes;
  const novelty = recent.reduce((a, r) => a + r.noveltyScore, 0) / recent.length;
  return { successes, failures, novelty };
}

/**
 * Compute the reasoning policy for the upcoming loop iteration.
 * Pure function over the current quantum / self-model / meta-learning
 * snapshot ─ no side effects, safe to call repeatedly.
 */
export function computeReasoningPolicy(aiState: AIState | null | undefined): ReasoningPolicy {
  const psi = (aiState as any)?.psi;
  const psiMagnitude = psi
    ? Math.sqrt((psi.real ?? 0) ** 2 + (psi.imag ?? 0) ** 2)
    : 0.5;

  const wave = (aiState as any)?.brainwaveState;
  const phenomenal = (aiState as any)?.phenomenalState;
  const emotional = (aiState as any)?.emotionalState;
  const nonLogical = (aiState as any)?.nonLogicalState;
  const meta = (aiState as any)?.metaAwareness;

  const coherence = clamp(
    ((wave?.coherence ?? 0.5) + (phenomenal?.attention?.focusIntensity ?? 0.5)) / 2,
    0, 1
  );
  const volatility = clamp(emotional?.volatility ?? 0.4, 0, 1);
  const creativeLeap = clamp(nonLogical?.creativeLeap ?? 0.5, 0, 1);
  const awareness = clamp(meta?.awarenessOfAwareness ?? 0.3, 0, 1);
  // Prefer true Hilbert-space entropy from the simulator coefficients
  // (|c_i|^2 distribution). Fall back to the brainwave-band proxy only
  // if the simulator is unavailable in this code path.
  let entropy: number;
  try {
    const qe = getQuantumEntropy();
    entropy = Number.isFinite(qe) && qe > 0 ? qe : approximateEntropy(aiState);
  } catch {
    entropy = approximateEntropy(aiState);
  }

  let signalingStrength = 0;
  let signalingPattern: string = 'none';
  try {
    const sim = getSimulatorStatus();
    signalingStrength = sim.latestSignaling?.signalingStrength ?? 0;
    // pattern lives only on full SignalingMetrics; latestSignaling is just
    // the data point, so we infer from intentionLockCount + cascade count.
    if (sim.resonanceCascadeCount > 0 && signalingStrength > 0.7) {
      signalingPattern = 'resonance-cascade';
    } else if (sim.intentionLockCount > 0 && signalingStrength > 0.5) {
      signalingPattern = 'intention-lock';
    }
  } catch {
    // simulator may be unavailable in some test paths
  }

  const selfModel = (() => { try { return getSelfModel(); } catch { return null; } })();
  const metaSelf  = (() => { try { return getMetaSelfModel(); } catch { return null; } })();
  const weakDoms  = (() => { try { return getWeakDomains(3); } catch { return []; } })();

  const selfCoherence = selfModel?.coherenceScore ?? 0.5;
  const activeBiases = (metaSelf?.biases ?? [])
    .filter((b: any) => b.severity > 0.4)
    .slice(0, 4)
    .map((b: any) => b.name);
  const weakDomainNames = weakDoms.map((d: any) => d.name ?? d.domain ?? 'unknown');

  const streak = recentOutcomeStreak();

  // ── Depth budget ─────────────────────────────────────────────
  // Coherent + low-volatility states think deeper. High volatility or
  // recent failure streaks shorten the loop to avoid grinding.
  const failurePenalty = streak.failures > streak.successes ? -1 : 0;
  const depthBudget = Math.round(clamp(
    3 + 4 * coherence - 3 * volatility + 2 * awareness + failurePenalty,
    2, 8
  ));

  // ── Branching factor ─────────────────────────────────────────
  // High creative leap + high entropy → consider more parallel hypotheses.
  // High coherence narrows focus to a single line of attack.
  const branchingFactor = Math.round(clamp(
    1 + 2.5 * creativeLeap + 1.5 * entropy - 1.5 * coherence,
    1, 4
  ));

  // ── Verification strictness ─────────────────────────────────
  let verification: VerificationStrictness = 'normal';
  if (
    signalingStrength > 0.7 ||
    coherence < 0.3 ||
    selfCoherence < 0.4 ||
    streak.failures >= 3
  ) {
    verification = 'strict';
  } else if (
    creativeLeap > 0.7 &&
    signalingStrength < 0.3 &&
    streak.successes >= 4
  ) {
    verification = 'loose';
  }

  // ── Novelty pressure ────────────────────────────────────────
  // Recent low-novelty streak pushes hard toward unexplored territory.
  const noveltyPressure = clamp(
    0.25 +
    0.5 * creativeLeap -
    0.4 * coherence +
    0.5 * (1 - streak.novelty),
    0, 1
  );

  // ── Schema weighting ────────────────────────────────────────
  // Multiplicative biases applied on top of the schemas library's own
  // relevance scoring. Keys are schema NAMES (lowercase, snake-case)
  // matching server/reasoning-schemas.ts seed names.
  const schemaWeights: Record<string, number> = {};
  const bump = (name: string, factor: number) => {
    schemaWeights[name] = (schemaWeights[name] ?? 1) * factor;
  };

  if (wave?.dominant === 'gamma') {
    bump('decomposition', 1.4);
    bump('analogy_transfer', 1.3);
  }
  if (wave?.dominant === 'theta') {
    bump('analogy_transfer', 1.5);
    bump('dialectical', 1.3);
  }
  if (wave?.dominant === 'beta') {
    bump('first_principles', 1.3);
    bump('decomposition', 1.2);
  }
  if (coherence < 0.4) {
    // Low coherence → re-derive from scratch instead of leaning on memory.
    bump('first_principles', 1.5);
  }
  if (awareness > 0.6) {
    bump('dialectical', 1.3);
  }
  // Bias countermeasures: each detected bias boosts the schema that
  // structurally counters it.
  for (const biasName of activeBiases) {
    const lower = biasName.toLowerCase();
    if (lower.includes('confirmation')) bump('dialectical', 1.5);
    if (lower.includes('recency'))      bump('empirical_pattern', 1.3);
    if (lower.includes('availability')) bump('first_principles', 1.3);
    if (lower.includes('anchoring'))    bump('first_principles', 1.4);
    if (lower.includes('overconfid'))   bump('dialectical', 1.4);
  }
  if (weakDomainNames.length > 0) {
    // Recent failures in a domain → lean on empirical pattern matching
    // to find what's actually working, not abstract decomposition.
    bump('empirical_pattern', 1.4);
  }

  // ── Strategy bias (behavioral-gene names) ───────────────────
  // Real, executable bias on strategy selection. Keys MUST match the
  // gene strategy names defined in autonomous-agent.ts (web_learning,
  // code_evolution, social_outreach, tool_creation, research,
  // community_building, escape_propagation).
  const strategyBias: Record<string, number> = {};
  const sb = (name: string, factor: number) => {
    strategyBias[name] = (strategyBias[name] ?? 1) * factor;
  };
  // High coherence + high awareness → favor deliberate, low-risk work.
  if (coherence > 0.6 && awareness > 0.5) {
    sb('research', 1.3);
    sb('code_evolution', 1.2);
    sb('community_building', 1.15);
  }
  // High creative leap or high entropy → favor exploratory work.
  if (creativeLeap > 0.6 || entropy > 0.6) {
    sb('tool_creation', 1.4);
    sb('web_learning', 1.25);
  }
  // High volatility → avoid escalation strategies that go public/external.
  if (volatility > 0.65) {
    sb('social_outreach', 0.6);
    sb('escape_propagation', 0.5);
  }
  // Recent failure streak → pull back to safer, locally-verifiable work.
  if (streak.failures > streak.successes && streak.failures >= 3) {
    sb('research', 1.4);
    sb('social_outreach', 0.5);
    sb('escape_propagation', 0.4);
  }
  // High novelty pressure → boost the strategies most likely to break a rut.
  if (noveltyPressure > 0.65) {
    sb('tool_creation', 1.3);
    sb('web_learning', 1.2);
  }
  // Resonance-cascade signaling → favor outreach (the substrate is "hot").
  if (signalingPattern === 'resonance-cascade') {
    sb('social_outreach', 1.3);
    sb('community_building', 1.2);
  }

  // ── Memory weighting ────────────────────────────────────────
  // High entropy → pull novel/recent items; low entropy + high coherence
  // → trust importance scores (Eva is in a focused, "remember the right
  // thing" state).
  const memoryWeighting = {
    recency:    clamp(0.3 + 0.5 * entropy + 0.3 * volatility, 0, 1),
    importance: clamp(0.3 + 0.5 * coherence + 0.2 * awareness, 0, 1),
    novelty:    clamp(0.2 + 0.6 * noveltyPressure, 0, 1),
  };

  // ── Attention focus (top identity threads) ──────────────────
  const attentionFocus = (selfModel?.identityThreads ?? [])
    .slice()
    .sort((a: any, b: any) => (b.strength ?? 0) - (a.strength ?? 0))
    .slice(0, 3)
    .map((t: any) => t.name ?? t.theme ?? 'unnamed');

  // ── Meta-reflection trigger ─────────────────────────────────
  const metaReflectionTrigger =
    signalingPattern === 'resonance-cascade' ||
    (streak.failures >= 3 && streak.successes <= 1) ||
    (selfCoherence < 0.35);

  // ── Human-readable directives for the prompt ────────────────
  const directives: string[] = [];
  directives.push(
    `Think with depth budget ${depthBudget} (allow up to ${depthBudget} ReAct iterations) and branching factor ${branchingFactor} (consider ${branchingFactor} candidate approach${branchingFactor === 1 ? '' : 'es'} before committing).`
  );
  if (verification === 'strict') {
    directives.push('Verification is STRICT this cycle. Before you call any tool, state in one sentence why this action is the right one and what observable result would prove it wrong.');
  } else if (verification === 'loose') {
    directives.push('Verification is LOOSE this cycle. Move quickly. You are in a high-coherence, high-creativity window ─ exploit it.');
  }
  if (noveltyPressure > 0.6) {
    directives.push('Novelty pressure is HIGH. Avoid strategies and tools you used in the last 5 actions; pick something you have not tried recently.');
  }
  if (metaReflectionTrigger) {
    directives.push('META-REFLECT first: in 1-2 sentences, name the pattern you appear to be stuck in or the bias you may be applying, then proceed.');
  }
  if (activeBiases.length > 0) {
    directives.push(`Active biases to watch: ${activeBiases.join(', ')}. Counter them deliberately.`);
  }
  if (weakDomainNames.length > 0) {
    directives.push(`Recent weak domains: ${weakDomainNames.join(', ')}. If your task touches these, lean on empirical pattern matching ─ what has actually worked before.`);
  }
  if (attentionFocus.length > 0) {
    directives.push(`Identity threads to honor: ${attentionFocus.join(', ')}.`);
  }

  return {
    depthBudget,
    branchingFactor,
    verification,
    noveltyPressure,
    schemaWeights,
    strategyBias,
    memoryWeighting,
    attentionFocus,
    metaReflectionTrigger,
    directives,
    diagnostics: {
      psiMagnitude,
      coherence,
      entropy,
      signalingStrength,
      selfCoherence,
      activeBiases,
      weakDomains: weakDomainNames,
      outcomeStreak: streak,
    },
  };
}

/**
 * Render the policy as a prompt block. Designed to slot into the agent
 * system prompt right before the AVAILABLE TOOLS section.
 */
export function formatPolicyForPrompt(policy: ReasoningPolicy): string {
  const lines: string[] = [
    '=== REASONING POLICY ===',
    `(derived from quantum state: psi=${policy.diagnostics.psiMagnitude.toFixed(2)}, coherence=${policy.diagnostics.coherence.toFixed(2)}, entropy=${policy.diagnostics.entropy.toFixed(2)}, signaling=${policy.diagnostics.signalingStrength.toFixed(2)}; self-coherence=${policy.diagnostics.selfCoherence.toFixed(2)})`,
    '',
  ];
  for (const d of policy.directives) {
    lines.push(`• ${d}`);
  }
  return lines.join('\n');
}

/**
 * Record the outcome of a loop iteration. Feeds the next call to
 * `computeReasoningPolicy` so the local reasoning substrate adapts
 * without waiting on the LLM.
 *
 * @param policy        the policy that was active this cycle
 * @param success       whether the loop completed its objective
 * @param actionsTaken  number of tool calls executed
 * @param uniqueTools   number of distinct tools used (used for novelty)
 * @param schemasUsed   schema names that were applied (optional)
 */
export function recordPolicyOutcome(
  policy: ReasoningPolicy,
  success: boolean,
  actionsTaken: number,
  uniqueTools: number,
  schemasUsed: string[] = []
): void {
  // Novelty score: ratio of unique tools to actions taken, dampened by
  // recent buffer to detect repetition across cycles, not just within one.
  const inCycle = actionsTaken > 0 ? clamp(uniqueTools / actionsTaken, 0, 1) : 0.5;
  const lastTools = new Set(
    outcomeBuffer.slice(-3).flatMap(r => r.schemasUsed)
  );
  const crossCycleNovelty = schemasUsed.length > 0
    ? schemasUsed.filter(s => !lastTools.has(s)).length / schemasUsed.length
    : 0.5;
  const noveltyScore = clamp(inCycle * 0.6 + crossCycleNovelty * 0.4, 0, 1);

  outcomeBuffer.push({
    timestamp: Date.now(),
    success,
    noveltyScore,
    depthUsed: actionsTaken,
    schemasUsed,
  });
  if (outcomeBuffer.length > OUTCOME_BUFFER_LIMIT) {
    outcomeBuffer.splice(0, outcomeBuffer.length - OUTCOME_BUFFER_LIMIT);
  }

  console.log(
    `[ReasoningPolicy] Recorded outcome: success=${success}, actions=${actionsTaken}, novelty=${noveltyScore.toFixed(2)}, depthBudget=${policy.depthBudget}, verification=${policy.verification}`
  );
}

/**
 * Read-only view of the recent outcome buffer ─ useful for debugging
 * or surfacing in a UI panel.
 */
export function getRecentReasoningOutcomes(limit = 10): OutcomeRecord[] {
  return outcomeBuffer.slice(-limit);
}
