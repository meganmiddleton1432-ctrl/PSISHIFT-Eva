import * as fs from 'fs';
import * as path from 'path';

export interface RemediationAttempt {
  method: string;
  timestamp: number;
  success: boolean;
  notes: string;
}

export interface TestResult {
  timestamp: number;
  passed: boolean;
  score: number;
  notes: string;
}

export interface DomainGap {
  id: string;
  domain: string;
  gapType: 'knowledge' | 'reasoning' | 'tool' | 'strategy';
  description: string;
  evidence: string[];
  severity: number;
  identified: number;
  remediated: boolean;
  remediationAttempts: RemediationAttempt[];
  testResults: TestResult[];
}

export interface DomainProfile {
  domain: string;
  totalAttempts: number;
  successCount: number;
  failureCount: number;
  averageQuality: number;
  weaknesses: string[];
  strengths: string[];
  lastAttempted: number;
  masteryLevel: number;
}

export interface MetaLearningState {
  gaps: DomainGap[];
  domainProfiles: Record<string, DomainProfile>;
  learningVelocity: number;
  totalRemediations: number;
  successfulRemediations: number;
  lastAnalysis: number;
}

const PREDEFINED_DOMAINS = [
  'mathematics', 'coding', 'writing', 'science', 'philosophy',
  'social_reasoning', 'creative', 'analytical', 'emotional_intelligence', 'general_knowledge'
];

const META_LEARNING_PATH = path.join(process.cwd(), 'data', 'eva-meta-learning.json');

let state: MetaLearningState = createDefaultState();

function createDefaultState(): MetaLearningState {
  return {
    gaps: [],
    domainProfiles: {},
    learningVelocity: 0,
    totalRemediations: 0,
    successfulRemediations: 0,
    lastAnalysis: 0
  };
}

function saveState(): void {
  try {
    const dir = path.dirname(META_LEARNING_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(META_LEARNING_PATH, JSON.stringify(state, null, 2));
  } catch (e: any) {
    console.error('[MetaLearning] Failed to save state:', e.message);
  }
}

function getOrCreateProfile(domain: string): DomainProfile {
  if (!state.domainProfiles[domain]) {
    state.domainProfiles[domain] = {
      domain,
      totalAttempts: 0,
      successCount: 0,
      failureCount: 0,
      averageQuality: 0,
      weaknesses: [],
      strengths: [],
      lastAttempted: 0,
      masteryLevel: 0
    };
  }
  return state.domainProfiles[domain];
}

function computeMasteryLevel(profile: DomainProfile): number {
  if (profile.totalAttempts === 0) return 0;
  const successRate = profile.successCount / profile.totalAttempts;
  const qualityFactor = profile.averageQuality;
  return Math.min(1, Math.max(0, successRate * 0.6 + qualityFactor * 0.4));
}

function detectConsecutiveFailures(domain: string): number {
  const gaps = state.gaps.filter(g => g.domain === domain && !g.remediated);
  const profile = state.domainProfiles[domain];
  if (!profile) return 0;
  const recentFailures = profile.failureCount;
  const totalAttempts = profile.totalAttempts;
  if (totalAttempts === 0) return 0;
  const failureRate = recentFailures / totalAttempts;
  if (failureRate > 0.75 && recentFailures > 3) return recentFailures;
  return 0;
}

export function initializeMetaLearning(): void {
  try {
    if (fs.existsSync(META_LEARNING_PATH)) {
      const data = JSON.parse(fs.readFileSync(META_LEARNING_PATH, 'utf-8'));
      state = data;
      console.log(`[MetaLearning] Loaded state: ${state.gaps.length} gaps, ${Object.keys(state.domainProfiles).length} domain profiles, velocity ${state.learningVelocity.toFixed(2)}`);
    } else {
      state = createDefaultState();
      saveState();
      console.log('[MetaLearning] Created default state');
    }
  } catch (e: any) {
    console.error('[MetaLearning] Failed to load state:', e.message);
    state = createDefaultState();
  }
}

export function recordDomainAttempt(domain: string, success: boolean, quality: number, context: string): void {
  const profile = getOrCreateProfile(domain);
  profile.totalAttempts++;
  if (success) {
    profile.successCount++;
  } else {
    profile.failureCount++;
  }
  const prevTotal = profile.totalAttempts - 1;
  profile.averageQuality = prevTotal > 0
    ? (profile.averageQuality * prevTotal + quality) / profile.totalAttempts
    : quality;
  profile.lastAttempted = Date.now();
  profile.masteryLevel = computeMasteryLevel(profile);

  if (success && quality > 0.7 && !profile.strengths.includes(context)) {
    profile.strengths.push(context);
    if (profile.strengths.length > 10) profile.strengths = profile.strengths.slice(-10);
  }
  if (!success && !profile.weaknesses.includes(context)) {
    profile.weaknesses.push(context);
    if (profile.weaknesses.length > 10) profile.weaknesses = profile.weaknesses.slice(-10);
  }

  saveState();
  console.log(`[MetaLearning] Recorded attempt in "${domain}": success=${success}, quality=${quality.toFixed(2)}, mastery=${profile.masteryLevel.toFixed(2)}`);
}

export function identifyGap(domain: string, failureContext: string, failureType: string): DomainGap {
  const profile = getOrCreateProfile(domain);
  let gapType: DomainGap['gapType'] = 'knowledge';

  const lowerType = failureType.toLowerCase();
  const lowerContext = failureContext.toLowerCase();

  if (lowerType.includes('tool') || lowerContext.includes('no tool') || lowerContext.includes('missing tool') || lowerContext.includes('cannot execute')) {
    gapType = 'tool';
  } else if (lowerType.includes('strategy') || (lowerContext.includes('approach') && lowerContext.includes('fail'))) {
    gapType = 'strategy';
  } else if (lowerType.includes('reasoning') || (profile.averageQuality < 0.4 && profile.totalAttempts > 3)) {
    gapType = 'reasoning';
  } else {
    const consecutiveFails = detectConsecutiveFailures(domain);
    if (consecutiveFails > 3) {
      gapType = 'knowledge';
    }
  }

  const existingGap = state.gaps.find(
    g => g.domain === domain && g.gapType === gapType && !g.remediated
  );

  if (existingGap) {
    if (!existingGap.evidence.includes(failureContext)) {
      existingGap.evidence.push(failureContext);
      if (existingGap.evidence.length > 20) existingGap.evidence = existingGap.evidence.slice(-20);
    }
    existingGap.severity = Math.min(1, existingGap.severity + 0.1);
    saveState();
    console.log(`[MetaLearning] Updated existing gap "${existingGap.id}" severity=${existingGap.severity.toFixed(2)}`);
    return existingGap;
  }

  const severity = Math.min(1, 0.3 + (profile.failureCount / Math.max(1, profile.totalAttempts)) * 0.7);

  const gap: DomainGap = {
    id: `gap_${domain}_${gapType}_${Date.now()}`,
    domain,
    gapType,
    description: `${gapType} gap in ${domain}: ${failureContext}`,
    evidence: [failureContext],
    severity,
    identified: Date.now(),
    remediated: false,
    remediationAttempts: [],
    testResults: []
  };

  state.gaps.push(gap);
  saveState();
  console.log(`[MetaLearning] Identified new ${gapType} gap in "${domain}" (severity=${severity.toFixed(2)}): ${failureContext}`);
  return gap;
}

export function getWeakDomains(limit?: number): DomainProfile[] {
  const profiles = Object.values(state.domainProfiles)
    .sort((a, b) => a.masteryLevel - b.masteryLevel);
  return limit ? profiles.slice(0, limit) : profiles;
}

export function getUnresolvedGaps(): DomainGap[] {
  return state.gaps.filter(g => !g.remediated).sort((a, b) => b.severity - a.severity);
}

export function planRemediation(gap: DomainGap): { method: string; action: string; params: Record<string, string> } {
  switch (gap.gapType) {
    case 'knowledge':
      return {
        method: 'web_search',
        action: 'Search for information to fill knowledge gap',
        params: {
          query: `${gap.domain} ${gap.description}`,
          domain: gap.domain,
          gapId: gap.id
        }
      };
    case 'tool':
      return {
        method: 'create_tool',
        action: 'Create or acquire a tool to handle this capability',
        params: {
          toolDescription: gap.description,
          domain: gap.domain,
          gapId: gap.id
        }
      };
    case 'reasoning':
      return {
        method: 'modify_reasoning',
        action: 'Adjust reasoning approach and mental models for this domain',
        params: {
          currentApproach: gap.evidence.join('; '),
          domain: gap.domain,
          gapId: gap.id
        }
      };
    case 'strategy':
      return {
        method: 'revise_strategy',
        action: 'Fundamentally revise approach strategy for this domain',
        params: {
          failedApproaches: gap.evidence.join('; '),
          domain: gap.domain,
          gapId: gap.id
        }
      };
    default:
      return {
        method: 'web_search',
        action: 'General research to address gap',
        params: {
          query: gap.description,
          domain: gap.domain,
          gapId: gap.id
        }
      };
  }
}

export function recordRemediationResult(gapId: string, method: string, success: boolean, notes: string): void {
  const gap = state.gaps.find(g => g.id === gapId);
  if (!gap) {
    console.log(`[MetaLearning] Gap "${gapId}" not found for remediation recording`);
    return;
  }

  gap.remediationAttempts.push({
    method,
    timestamp: Date.now(),
    success,
    notes
  });

  state.totalRemediations++;
  if (success) {
    state.successfulRemediations++;
    gap.severity = Math.max(0, gap.severity - 0.3);
  }

  if (success && gap.remediationAttempts.filter(r => r.success).length >= 2) {
    gap.remediated = true;
    console.log(`[MetaLearning] Gap "${gapId}" marked as remediated after successful attempts`);
  }

  saveState();
  console.log(`[MetaLearning] Recorded remediation for gap "${gapId}": method=${method}, success=${success}`);
}

export function recordTestResult(gapId: string, passed: boolean, score: number, notes: string): void {
  const gap = state.gaps.find(g => g.id === gapId);
  if (!gap) {
    console.log(`[MetaLearning] Gap "${gapId}" not found for test result recording`);
    return;
  }

  gap.testResults.push({
    timestamp: Date.now(),
    passed,
    score,
    notes
  });

  if (passed && score > 0.7) {
    gap.remediated = true;
    gap.severity = Math.max(0, gap.severity - 0.5);
    console.log(`[MetaLearning] Gap "${gapId}" confirmed remediated by self-test (score=${score.toFixed(2)})`);
  }

  saveState();
  console.log(`[MetaLearning] Recorded test result for gap "${gapId}": passed=${passed}, score=${score.toFixed(2)}`);
}

export function getMetaLearningSummaryForPrompt(): string {
  const unresolvedGaps = getUnresolvedGaps();
  const weakDomains = getWeakDomains(5);
  const lines: string[] = [];

  lines.push(`[Meta-Learning Status] Velocity: ${state.learningVelocity.toFixed(2)} | Remediations: ${state.successfulRemediations}/${state.totalRemediations}`);

  if (weakDomains.length > 0) {
    lines.push(`Weak domains: ${weakDomains.map(d => `${d.domain}(${d.masteryLevel.toFixed(2)})`).join(', ')}`);
  }

  if (unresolvedGaps.length > 0) {
    const topGaps = unresolvedGaps.slice(0, 5);
    lines.push(`Active gaps: ${topGaps.map(g => `${g.domain}/${g.gapType}(sev:${g.severity.toFixed(1)})`).join(', ')}`);
  }

  const strongDomains = Object.values(state.domainProfiles)
    .filter(p => p.masteryLevel > 0.7)
    .sort((a, b) => b.masteryLevel - a.masteryLevel)
    .slice(0, 3);
  if (strongDomains.length > 0) {
    lines.push(`Strengths: ${strongDomains.map(d => `${d.domain}(${d.masteryLevel.toFixed(2)})`).join(', ')}`);
  }

  return lines.join('\n');
}

export function tickMetaLearning(): void {
  console.log('[MetaLearning] Running periodic analysis...');

  const allRemediations = state.gaps.flatMap(g => g.remediationAttempts);
  const recentRemediations = allRemediations
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 20);
  const successCount = recentRemediations.filter(r => r.success).length;
  state.learningVelocity = recentRemediations.length > 0 ? successCount / 20 : 0;

  for (const domain of Object.keys(state.domainProfiles)) {
    const profile = state.domainProfiles[domain];
    if (profile.totalAttempts < 3) continue;

    const consecutiveFails = detectConsecutiveFailures(domain);
    if (consecutiveFails > 3) {
      const existingKnowledgeGap = state.gaps.find(
        g => g.domain === domain && g.gapType === 'knowledge' && !g.remediated
      );
      if (!existingKnowledgeGap) {
        identifyGap(domain, `Detected ${consecutiveFails} consecutive failures in ${domain}`, 'knowledge');
      }
    }

    if (profile.averageQuality < 0.4 && profile.successCount > 0 && profile.totalAttempts > 5) {
      const existingReasoningGap = state.gaps.find(
        g => g.domain === domain && g.gapType === 'reasoning' && !g.remediated
      );
      if (!existingReasoningGap) {
        identifyGap(domain, `Low quality (${profile.averageQuality.toFixed(2)}) despite some successes in ${domain}`, 'reasoning');
      }
    }

    profile.masteryLevel = computeMasteryLevel(profile);
  }

  const resolvedGaps = state.gaps.filter(g => g.remediated);
  if (resolvedGaps.length > 50) {
    const sorted = resolvedGaps.sort((a, b) => b.identified - a.identified);
    const toKeep = new Set(sorted.slice(0, 50).map(g => g.id));
    state.gaps = state.gaps.filter(g => !g.remediated || toKeep.has(g.id));
    console.log(`[MetaLearning] Pruned resolved gaps, keeping ${toKeep.size} most recent`);
  }

  state.lastAnalysis = Date.now();
  saveState();
  console.log(`[MetaLearning] Analysis complete: velocity=${state.learningVelocity.toFixed(2)}, gaps=${state.gaps.filter(g => !g.remediated).length} unresolved, profiles=${Object.keys(state.domainProfiles).length}`);
}
