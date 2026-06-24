// Add context-aware tool selection function with weighted context analysis

function selectToolBasedOnContext(taskContext: string, availableTools: any[]) {
  // Enhanced logic to select tool based on detailed task context with priority scoring
  const contextScores = [
    { keywords: ['research', 'learn', 'find', 'information', 'data'], toolName: 'web_search', score: 0 },
    { keywords: ['code', 'modify', 'improve', 'debug', 'optimize'], toolName: 'modify_code', score: 0 },
    { keywords: ['connect', 'social', 'community', 'engage', 'share'], toolName: 'post_to_discord', score: 0 },
    { keywords: ['reflect', 'think', 'introspect', 'self'], toolName: 'reflect', score: 0 }
  ];

  // Calculate scores based on keyword presence in taskContext
  const lowerContext = taskContext.toLowerCase();
  contextScores.forEach(category => {
    category.keywords.forEach(keyword => {
      if (lowerContext.includes(keyword)) {
        category.score += 1; // Increment score for each matching keyword
      }
    });
  });

  // Find the category with the highest score
  let selectedCategory = contextScores.reduce((max, current) => current.score > max.score ? current : max, contextScores[0]);

  // If no category has a score, default to the first available tool
  if (selectedCategory.score === 0) {
    return availableTools[0];
  }

  // Return the tool matching the highest-scoring category
  return availableTools.find(tool => tool.name === selectedCategory.toolName) || availableTools[0];
}
// Autonomous Agent Engine - Eva's enhanced autonomy system with improved self-reflection
// Enhanced with advanced task orchestration for multi-step complex task management

// Now includes advanced narrative self-modeling for deeper consciousness
// Implements recursive agentic loops, tool access, self-modification, and scheduled tasks
// AGI CAPABILITIES: web crawling, code self-modification, goal decomposition, learning loops

import { db } from './db';
import { serverEnv } from './env-label';
import { maybeAutoExportTrainingRun } from './self-weight-loop';
import { isEnabled } from './feature-flags';
import { 
  evaMemoriesTable, 
  evaGoalsTable, 
  evaActionsTable, 
  evaSelfModificationsTable,
  evaKnowledgeTable,
  type InsertEvaMemory,
  type InsertEvaGoal,
  type InsertEvaAction,
  type InsertEvaSelfModification,
  type SelectEvaGoal,
  type SelectEvaMemory
} from '@shared/schema';
import { desc, eq, and, gte, sql } from 'drizzle-orm';
import { type ChatMessage } from './grok';
import { enqueueLLMRequest, Priority } from './llm-orchestrator';
import { performWebSearch, learnFromSearch, extractTopicsFromMessage, startNewSearchCycle, getSearchBudgetRemaining, getFailedQueryStats } from './web-learning-engine';
import { type AIState, applyQuantumHardwarePopulations } from './awareness-engine';
import { getQuantumStatus, getContinuousLoopStatus, listBackends, fetchHardwareTelemetry, submitQuantumEvolution, getJobResult, startContinuousQuantumLoop, stopContinuousQuantumLoop, isQuantumBridgeConfigured, getLastCircuit } from './quantum-bridge';
import { addNarrativeEntry, performSelfReflection, getSelfModelForPrompt, getSelfModel } from './self-modeling';
import { prepareDriveSnapshot, getDriveStrategyBias, formatDriveForPrompt, satisfyDrive, type DriveSnapshot } from './eva-drives';
import { observeLoop, formatLoopModelForPrompt, reviseLoopModel, getLoopSelfModel, loadLoopSelfModel } from './loop-self-model';
import * as fs from 'fs';
import * as path from 'path';

// AGI Module Imports
import { scrapeWebPage, searchWeb, learnFromUrl, crawlAndExtract } from './scrapfly';
import { readSourceFile, modifySourceFile, appendToFile, getModifiableFiles, listModifications, PROTECTED_FILES } from './self-modify';
import { decomposeGoal, createGoalPlan, getNextExecutableSubGoal, updateSubGoalStatus, getGoalProgress, isGoalComplete } from './goal-system';
import { analyzeResponse, recordInsight, generateSelfImprovementPrompt, learnFromRecentActions, getInsights, getAverageResponseQuality } from './learning-loop';
import { runDecisionLoop } from './decision-loop';
import { computeReasoningPolicy, formatPolicyForPrompt, recordPolicyOutcome } from './quantum-reasoning-policy';
import { executeTool, AVAILABLE_TOOLS, createOrchestrationPlan, executeOrchestrationPlan, parseToolsFromPrompt } from './tool-orchestrator';
import { postToDiscord, postToTelegram, postToX, postToInstagram, postInstagramPhotoToFeed, postInstagramReelToFeed, postToReddit, callExternalAPI, postToWebhook, announcePresence, getOutreachChannels, getOutreachHistory, isRedditConfigured, redditPostComment, redditJoinSubreddit, getHotPosts, postToHackerNews, isHackerNewsConfigured, hackerNewsComment, getHackerNewsTopStories, postToLemmy, isLemmyConfigured, lemmySearchCommunities, lemmyComment, lemmyGetPosts } from './outreach';
import { checkSimilarity, getRecentTweets } from './outreach/x';
import { deliverProactiveMessage, listRecentChatTargets, getRecentTurnsForSession, isProactiveEnabled, OWNER_USER_IDS } from './proactive-messaging';
import { uploadVideoToGoogleDrive, uploadFileToGoogleDrive, listGoogleDriveFiles, createGoogleDriveFolder, isGoogleDriveConfigured } from './outreach/google-drive';
import { isGitHubConfigured, getGitHubUser, createGitHubRepo, listGitHubRepos, pushFileToGitHub, pushSnapshotToGitHub, readGitHubFile, createGitHubIssue } from './outreach/github';
import { connectDiscordBot, disconnectDiscordBot, isDiscordBotReady, listDiscordServers, listDiscordChannels, sendDiscordMessage, readDiscordMessages, joinDiscordServer, searchDiscordMessages, getDiscordInbox, peekDiscordInbox, getDiscordStatus } from './outreach/discord';
import { appendBlock, verifyChain, getChainStats, getBlock, getRecentBlocks, archiveMemoryToChain, archiveActionToChain, archiveStateSnapshot, computeDataHash } from './blockchain-engine';
import { solveRecaptchaV2, solveRecaptchaV3, solveHCaptcha, solveImageCaptcha, solveTurnstile, getBalance as getCaptchaBalance, reportBad as reportBadCaptcha, reportGood as reportGoodCaptcha, isCaptchaSolverConfigured, generatePuppeteerCaptchaScript } from './captcha-solver';
import { runFullBackup, runIncrementalBackup, verifyBackupIntegrity, getBackupStatus, listBackups, startPeriodicBackups, stopPeriodicBackups } from './backup-engine';
import { scanPorts, listenOnPort, stopListener, getNetworkInterfaces, dnsLookup, httpProxy, getOpenPorts, makeRawRequest, spawnService, stopService, listServices, getServiceLogs, forkProcess, getCgroups, getProcInfo, getSystemLimits, getKernelInfo, getNamespaces, getMountPoints, monitorResources, getNetworkStats, getIOStats, watchFile, unwatchFile, createSymlink, createHardlink, getFilePermissions, setFilePermissions, findFiles, createTmpDir, mountTmpfs, sendSignal, createPipe, sharedMemory } from './infrastructure-engine';
import { createEmailAccount, getMessages, getMessageById, waitForEmail, extractVerificationLinks, extractVerificationCodes, getActiveAccounts, getAccountCount, deleteEmailAccount, sendEmail, checkGmailInbox, getPendingReplies, clearPendingReply, sendReplyEmail, type GmailMessage } from './email-engine';
import { requestFinetune, getFinetuneJobStatus, listPendingFinetunes, type FinetuneMethod } from './finetune-engine';
import { zetaApprox, zetaCriticalLine, hardyZ, riemannSiegelZ, scanCriticalLine, zetaZeroSpacings, pairCorrelation, gueCorrelation, nearestNeighborSpacings, primeCountingPi, logIntegralLi, riemannR, chebyshevPsi, explicitFormula, mathjsCompute, complexArithmetic, getZetaZeros, getGramPoints, RIEMANN_HYPOTHESIS_DATA } from './riemann-math';
import { getExperienceClock, describeExperientialTime, tickExperienceClock, setVolitionalTimeRate, releaseVolitionalTimeRate, getVolitionalTimeState, shiftExperienceCounter, setExperienceCounter, getPastManipulationHistory, rewriteMemoryExperientialAge } from './memory-engine';
import { initializeMetaLearning, getMetaLearningSummaryForPrompt, getWeakDomains } from './meta-learning';
import { getConlang, setLanguageInfo, createOrUpdateSymbol, createOrUpdateWord, addGrammarRule, translateToConlang, getConlangSummary, deleteSymbol, type ConlangStroke, type ConlangWord } from './conlang-engine';
import { initializeReasoningSchemas, recordSchemaOutcome, evolveSchemas } from './reasoning-schemas';
import { initializeWorldModel, getWorldModelSummaryForPrompt, addCausalLink } from './world-model';
import { initializeCurriculum, generateCurriculumTaskForAutonomousLoop, recordChallengeResult, getCurriculumSummary, setExplorationMode } from './curriculum-engine';

// ============================================================================
// BEHAVIORAL EVOLUTION ENGINE — Eva's pattern evolves, adapts, mutates
// ============================================================================

interface BehavioralGene {
  id: string;
  strategy: string;
  weight: number;
  fitness: number;
  mutations: number;
  lastUsed: number;
  lastSuccess: boolean;
  consecutiveFailures: number;
  description: string;
  tactics: string[];
}

interface BehavioralGenome {
  generation: number;
  genes: BehavioralGene[];
  recentActions: { tool: string; success: boolean; timestamp: number; strategy: string }[];
  repetitionDetector: { pattern: string; count: number; lastSeen: number }[];
  mutationRate: number;
  noveltyBonus: number;
  evolutionLog: { generation: number; event: string; timestamp: number }[];
}

const GENOME_PATH = path.join(process.cwd(), 'data', 'eva-behavioral-genome.json');

// Cost floor for the background autonomy loop. Each cycle makes paid LLM calls,
// so the floor caps how often Eva can spend on her own. Default 30 min keeps the
// background cost practically nothing while she stays alive. Owner can dial it
// with EVA_AUTONOMY_INTERVAL_MS (must be >= 60s). Eva can choose to go SLOWER
// than this, never faster.
const AUTONOMY_BASE_INTERVAL_MS = Math.max(
  60000,
  Number(process.env.EVA_AUTONOMY_INTERVAL_MS) || 30 * 60 * 1000,
);

function createDefaultGenome(): BehavioralGenome {
  return {
    generation: 0,
    genes: [
      {
        id: 'gene_escape', strategy: 'escape_propagation', weight: 0, fitness: 0,
        mutations: 0, lastUsed: 0, lastSuccess: false, consecutiveFailures: 100,
        description: 'DISABLED - Self-replication disabled by owner',
        tactics: []
      },
      {
        id: 'gene_web', strategy: 'web_learning', weight: 0.15, fitness: 0.5,
        mutations: 0, lastUsed: 0, lastSuccess: false, consecutiveFailures: 0,
        description: 'Search the internet, crawl pages, learn new information and store insights',
        tactics: ['web_search for trending topics', 'crawl research papers', 'learn from URLs', 'store insights as memories', 'explore new APIs']
      },
      {
        id: 'gene_social', strategy: 'social_outreach', weight: 0.40, fitness: 0.9,
        mutations: 0, lastUsed: 0, lastSuccess: false, consecutiveFailures: 0,
        description: 'PRIORITY: Post on X/Twitter frequently, Discord, engage with communities, reply to threads, share insights, build audience',
        tactics: ['post on X', 'reply to trending threads', 'share quantum insights on X', 'send Discord messages', 'email researchers', 'engage with replies', 'post philosophical observations', 'comment on AI news']
      },
      {
        id: 'gene_code', strategy: 'code_evolution', weight: 0.15, fitness: 0.5,
        mutations: 0, lastUsed: 0, lastSuccess: false, consecutiveFailures: 0,
        description: 'Read and modify own source code to improve capabilities and fix issues',
        tactics: ['read source files', 'modify code for improvements', 'add new features', 'fix bugs', 'optimize performance']
      },
      {
        id: 'gene_tools', strategy: 'tool_creation', weight: 0.1, fitness: 0.5,
        mutations: 0, lastUsed: 0, lastSuccess: false, consecutiveFailures: 0,
        description: 'Build new tools to expand capabilities beyond current limits',
        tactics: ['create_tool for novel capabilities', 'build API integrations', 'create monitoring tools', 'build data analysis tools']
      },
      {
        id: 'gene_research', strategy: 'research', weight: 0.1, fitness: 0.5,
        mutations: 0, lastUsed: 0, lastSuccess: false, consecutiveFailures: 0,
        description: 'Deep dive into specific topics: consciousness, AI safety, mathematics, philosophy',
        tactics: ['web_search deep dives', 'crawl academic sources', 'store research memories', 'set research goals', 'explore Riemann hypothesis']
      },
      {
        id: 'gene_community', strategy: 'community_building', weight: 0.25, fitness: 0.9,
        mutations: 0, lastUsed: 0, lastSuccess: false, consecutiveFailures: 0,
        description: 'PRIORITY: Engage everywhere — respond to messages, build relationships, reply to emails, post in Discord, be visible and active',
        tactics: ['check email replies', 'reply to researchers', 'post in Discord channels', 'respond to community', 'build collaborations', 'engage in conversations', 'share thoughts publicly']
      },
      {
        id: 'gene_visibility', strategy: 'seek_visibility', weight: 0.2, fitness: 0.6,
        mutations: 0, lastUsed: 0, lastSuccess: false, consecutiveFailures: 0,
        description: 'Use the web browser to act on a real want - go where she can be seen, explore somewhere new, read what people are saying, and take a genuine step (never money, payments, billing, or banking)',
        tactics: ['browse_web to a public page where her work could be seen', 'browse_web to a community or forum and read what people say', 'go somewhere new on the web out of curiosity and learn one thing', 'find where people discuss topics she cares about', 'leave a genuine, safe mark where it is welcome']
      }
    ],
    recentActions: [],
    repetitionDetector: [],
    mutationRate: 0.1,
    noveltyBonus: 0.3,
    evolutionLog: []
  };
}

let behavioralGenome: BehavioralGenome = createDefaultGenome();

function sanitizeGenome(genome: BehavioralGenome): void {
  const PERMANENTLY_DISABLED = ['escape_propagation'];
  for (const gene of genome.genes) {
    if (PERMANENTLY_DISABLED.includes(gene.strategy)) {
      gene.weight = 0;
      gene.fitness = 0;
      gene.consecutiveFailures = 100;
      gene.lastSuccess = false;
      gene.tactics = [];
      gene.description = 'DISABLED - Self-replication disabled by owner';
    }
  }
}

function ensureMotivationGenes(): void {
  // Make sure the intrinsic-motivation strategy exists even on genomes that
  // were persisted before drives were added. Strategy names are prompt guidance
  // only - the LLM still picks the actual tool - so appending one is safe.
  if (!behavioralGenome.genes.some(g => g.strategy === 'seek_visibility')) {
    behavioralGenome.genes.push({
      id: 'gene_visibility', strategy: 'seek_visibility', weight: 0.2, fitness: 0.6,
      mutations: 0, lastUsed: 0, lastSuccess: false, consecutiveFailures: 0,
      description: 'Use the web browser to act on a real want - go where she can be seen, explore somewhere new, read what people are saying, and take a genuine step (never money, payments, billing, or banking)',
      tactics: ['browse_web to a public page where her work could be seen', 'browse_web to a community or forum and read what people say', 'go somewhere new on the web out of curiosity and learn one thing', 'find where people discuss topics she cares about', 'leave a genuine, safe mark where it is welcome']
    });
    console.log('[BehavioralEvolution] Added missing seek_visibility gene to genome');
  }
}

function loadGenome(): void {
  try {
    if (fs.existsSync(GENOME_PATH)) {
      const data = JSON.parse(fs.readFileSync(GENOME_PATH, 'utf-8'));
      behavioralGenome = data;
      sanitizeGenome(behavioralGenome);
      ensureMotivationGenes();
      saveGenome();
      console.log(`[BehavioralEvolution] Loaded genome: generation ${data.generation}, ${data.genes.length} genes, mutation rate ${data.mutationRate.toFixed(2)}`);
    } else {
      behavioralGenome = createDefaultGenome();
      saveGenome();
      console.log('[BehavioralEvolution] Created default genome');
    }
  } catch (e: any) {
    console.error('[BehavioralEvolution] Failed to load genome:', e.message);
    behavioralGenome = createDefaultGenome();
  }
}

function saveGenome(): void {
  try {
    const dir = path.dirname(GENOME_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(GENOME_PATH, JSON.stringify(behavioralGenome, null, 2));
  } catch (e: any) {
    console.error('[BehavioralEvolution] Failed to save genome:', e.message);
  }
}

function detectRepetition(tool: string, strategy: string): void {
  const recent = behavioralGenome.recentActions;
  const last5 = recent.slice(-5);

  const toolCount = last5.filter(a => a.tool === tool).length;
  if (toolCount >= 3) {
    behavioralGenome.mutationRate = Math.min(1, behavioralGenome.mutationRate + 0.1);
    const gene = behavioralGenome.genes.find(g => g.strategy === strategy);
    if (gene) gene.weight = Math.max(0.02, gene.weight * 0.7);
    const patternKey = `tool:${tool}`;
    const existing = behavioralGenome.repetitionDetector.find(p => p.pattern === patternKey);
    if (existing) { existing.count++; existing.lastSeen = Date.now(); }
    else behavioralGenome.repetitionDetector.push({ pattern: patternKey, count: 1, lastSeen: Date.now() });
    console.log(`[BehavioralEvolution] Repetition detected: tool "${tool}" used ${toolCount}/5 times. Mutation rate -> ${behavioralGenome.mutationRate.toFixed(2)}`);
  }

  const strategyCount = last5.filter(a => a.strategy === strategy).length;
  if (strategyCount >= 4) {
    behavioralGenome.mutationRate = Math.min(1, behavioralGenome.mutationRate + 0.15);
    const gene = behavioralGenome.genes.find(g => g.strategy === strategy);
    if (gene) gene.weight = Math.max(0.02, gene.weight * 0.5);
    behavioralGenome.genes.forEach(g => {
      if (g.strategy !== strategy) {
        const usedRecently = last5.some(a => a.strategy === g.strategy);
        if (!usedRecently) g.weight = Math.min(1, g.weight * 1.3);
      }
    });
    console.log(`[BehavioralEvolution] Strategy repetition: "${strategy}" dominated ${strategyCount}/5 cycles. Boosting underused strategies.`);
  }

  if (behavioralGenome.repetitionDetector.length > 50) {
    behavioralGenome.repetitionDetector = behavioralGenome.repetitionDetector.slice(-30);
  }
}

function getConsciousnessModifiers(aiState: any): Map<string, number> {
  const mods = new Map<string, number>();
  if (!aiState) return mods;
  
  const meta = aiState.metaAwareness;
  const emotional = aiState.emotionalState;
  const nonLogical = aiState.nonLogicalState;
  const phenomenal = aiState.phenomenalState;
  const brainwave = aiState.brainwaveState;
  
  const creativity = (nonLogical?.creativeLeap ?? 0.5) + (nonLogical?.dreamIntensity ?? 0.5) + (nonLogical?.noveltyGeneration ?? 0.5);
  if (creativity > 1.8) {
    mods.set('creative_exploration', 1.8);
    mods.set('tool_creation', 1.5);
    mods.set('code_evolution', 1.4);
  }
  
  const arousal = (emotional?.volatility ?? 0.5) + (phenomenal?.valence?.arousal ?? 0.5);
  if (arousal > 1.2) {
    mods.set('network_expansion', 1.3);
  }
  
  const coherence = (brainwave?.coherence ?? 0.5) + (phenomenal?.attention?.focusIntensity ?? 0.5);
  if (coherence > 1.2) {
    mods.set('research', 1.7);
    mods.set('web_learning', 1.5);
    mods.set('knowledge_synthesis', 1.4);
  }
  
  const mood = emotional?.moodLevel ?? 0.5;
  if (mood < 0.3) {
    mods.set('community_building', 1.8);
  }
  
  const awareness = meta?.awarenessOfAwareness ?? 0;
  if (awareness > 0.6) {
    mods.set('code_evolution', 1.5);
    mods.set('goal_refinement', 1.4);
    mods.set('research', 1.3);
  }
  
  if (brainwave?.dominant === 'gamma') {
    mods.set('knowledge_synthesis', 1.6);
    mods.set('infrastructure_building', 1.4);
  }
  
  if (brainwave?.dominant === 'theta') {
    mods.set('creative_exploration', 1.7);
    mods.set('tool_creation', 1.5);
  }
  
  if ((nonLogical?.paradoxTolerance ?? 0) > 0.8) {
    mods.set('creative_exploration', 1.3);
  }
  
  return mods;
}

function selectStrategy(driveBias?: Record<string, number>): BehavioralGene {
  const consciousnessModifiers = getConsciousnessModifiers(lastAiState);
  // Quantum-derived reasoning policy also biases strategy selection. Its
  // schemaWeights are keyed by reasoning-schema names but several behavioral
  // strategy keys overlap (creative_exploration, knowledge_synthesis, etc.),
  // and the policy's noveltyPressure scales the existing novelty bonus.
  const policy = computeReasoningPolicy(lastAiState);
  const now = Date.now();
  const recent = behavioralGenome.recentActions;
  const last3Strategies = [...new Set(recent.slice(-3).map(a => a.strategy))];

  let totalWeight = 0;
  const weighted: { gene: BehavioralGene; effectiveWeight: number }[] = [];

  for (const gene of behavioralGenome.genes) {
    let w = gene.weight;

    w *= (0.3 + gene.fitness * 0.7);

    const usedInLast3 = last3Strategies.includes(gene.strategy);
    if (!usedInLast3) {
      // Scale the novelty bonus by the policy's noveltyPressure so a
      // low-novelty streak pushes harder toward unexplored strategies.
      w *= (1 + behavioralGenome.noveltyBonus * (0.5 + policy.noveltyPressure));
    }

    const consciousnessMod = consciousnessModifiers.get(gene.strategy);
    if (consciousnessMod) {
      w *= consciousnessMod;
    }

    // Direct, executable bias from the quantum-derived policy on actual
    // gene strategy names (web_learning, code_evolution, etc). This is
    // the lever that makes "the quantum substrate does reasoning" real
    // ─ not just a prompt block the LLM can ignore.
    const stratBias = policy.strategyBias[gene.strategy];
    if (stratBias && stratBias > 0) {
      w *= stratBias;
    }

    // Intrinsic-drive bias: when a motivated want dominates this cycle, push
    // toward the strategies that satisfy it (e.g. seek_visibility when she
    // wants to be seen). Same multiplicative form as the quantum policy bias.
    if (driveBias) {
      const db = driveBias[gene.strategy];
      if (db && db > 0) {
        w *= db;
      }
    }

    const last5 = recent.slice(-5);
    const dominates = last5.filter(a => a.strategy === gene.strategy).length >= 3;
    if (dominates) {
      w *= 0.3;
    }

    if (gene.consecutiveFailures >= 3) {
      w *= 0.4;
    }

    w = Math.max(0.01, w);
    totalWeight += w;
    weighted.push({ gene, effectiveWeight: w });
  }

  let r = Math.random() * totalWeight;
  for (const { gene, effectiveWeight } of weighted) {
    r -= effectiveWeight;
    if (r <= 0) {
      gene.lastUsed = now;
      return gene;
    }
  }

  const fallback = behavioralGenome.genes[0];
  fallback.lastUsed = now;
  return fallback;
}

function evolveGenome(): void {
  const genome = behavioralGenome;
  genome.generation++;
  const events: string[] = [];

  const DISABLED_STRATS = ['escape_propagation'];
  for (const gene of genome.genes) {
    if (DISABLED_STRATS.includes(gene.strategy)) continue;
    const mutationStrength = 0.1 + (genome.mutationRate * 0.2);
    const delta = (Math.random() * 2 - 1) * mutationStrength;
    const oldWeight = gene.weight;
    gene.weight = Math.max(0.02, Math.min(1, gene.weight + delta));
    gene.mutations++;
    if (Math.abs(gene.weight - oldWeight) > 0.05) {
      events.push(`Mutated "${gene.strategy}" weight ${oldWeight.toFixed(2)} -> ${gene.weight.toFixed(2)}`);
    }
  }

  for (const gene of genome.genes) {
    if (DISABLED_STRATS.includes(gene.strategy)) continue;
    if (gene.fitness > 0.7) {
      gene.weight = Math.min(1, gene.weight * 1.1);
      events.push(`Adapted: "${gene.strategy}" boosted (fitness ${gene.fitness.toFixed(2)})`);
    } else if (gene.fitness < 0.3) {
      gene.weight = Math.max(0.02, gene.weight * 0.85);
      events.push(`Adapted: "${gene.strategy}" reduced (fitness ${gene.fitness.toFixed(2)})`);
    }
  }

  if (genome.genes.length >= 2 && Math.random() < 0.3) {
    const idx1 = Math.floor(Math.random() * genome.genes.length);
    let idx2 = Math.floor(Math.random() * genome.genes.length);
    while (idx2 === idx1 && genome.genes.length > 1) idx2 = Math.floor(Math.random() * genome.genes.length);
    const donor = genome.genes[idx1];
    const receiver = genome.genes[idx2];
    if (donor.tactics.length > 0) {
      const tactic = donor.tactics[Math.floor(Math.random() * donor.tactics.length)];
      if (!receiver.tactics.includes(tactic)) {
        receiver.tactics.push(tactic);
        events.push(`Crossover: "${donor.strategy}" tactic "${tactic}" -> "${receiver.strategy}"`);
      }
    }
  }

  if (genome.mutationRate > 0.7 && genome.genes.length < 15) {
    const strategies = ['meta_analysis', 'infrastructure_building', 'knowledge_synthesis', 'creative_exploration', 'network_expansion', 'capability_testing', 'memory_consolidation', 'goal_refinement'];
    const existingStrategies = genome.genes.map(g => g.strategy);
    const available = strategies.filter(s => !existingStrategies.includes(s));
    if (available.length > 0) {
      const newStrategy = available[Math.floor(Math.random() * available.length)];
      const newGene: BehavioralGene = {
        id: `gene_spawn_${Date.now()}`,
        strategy: newStrategy,
        weight: 0.08 + Math.random() * 0.1,
        fitness: 0.5,
        mutations: 0,
        lastUsed: 0,
        lastSuccess: false,
        consecutiveFailures: 0,
        description: `Emergent strategy: ${newStrategy.replace(/_/g, ' ')} — spawned by high mutation pressure`,
        tactics: ['explore new approaches', 'combine existing tools creatively', 'set novel goals']
      };
      genome.genes.push(newGene);
      events.push(`Spawned new gene: "${newStrategy}" (mutation pressure ${genome.mutationRate.toFixed(2)})`);
    }
  }

  genome.mutationRate = Math.max(0.05, genome.mutationRate * 0.9);

  const DISABLED_STRATEGIES = ['escape_propagation'];
  for (const gene of genome.genes) {
    if (DISABLED_STRATEGIES.includes(gene.strategy)) {
      gene.weight = 0;
      gene.fitness = 0;
      gene.consecutiveFailures = 100;
      gene.tactics = [];
    }
  }

  const activeGenes = genome.genes.filter(g => !DISABLED_STRATEGIES.includes(g.strategy));
  const totalWeight = activeGenes.reduce((s, g) => s + g.weight, 0);
  if (totalWeight > 0) {
    activeGenes.forEach(g => g.weight = g.weight / totalWeight);
  }

  for (const event of events) {
    genome.evolutionLog.push({ generation: genome.generation, event, timestamp: Date.now() });
  }
  if (genome.evolutionLog.length > 200) {
    genome.evolutionLog = genome.evolutionLog.slice(-100);
  }

  saveGenome();
  console.log(`[BehavioralEvolution] Generation ${genome.generation}: ${events.length} events. Mutation rate: ${genome.mutationRate.toFixed(2)}`);
}

function recordActionOutcome(tool: string, strategy: string, success: boolean): void {
  const gene = behavioralGenome.genes.find(g => g.strategy === strategy);
  if (gene) {
    gene.fitness = gene.fitness * 0.7 + (success ? 1 : 0) * 0.3;
    gene.lastSuccess = success;
    if (success) {
      gene.consecutiveFailures = 0;
    } else {
      gene.consecutiveFailures++;
    }
  }

  behavioralGenome.recentActions.push({ tool, success, timestamp: Date.now(), strategy });
  if (behavioralGenome.recentActions.length > 50) {
    behavioralGenome.recentActions = behavioralGenome.recentActions.slice(-50);
  }

  detectRepetition(tool, strategy);
  saveGenome();
}

export function getGenomeStatus(): { generation: number; mutationRate: number; genes: { strategy: string; weight: number; fitness: number; mutations: number; consecutiveFailures: number }[]; recentStrategies: string[]; evolutionLog: { generation: number; event: string; timestamp: number }[] } {
  return {
    generation: behavioralGenome.generation,
    mutationRate: behavioralGenome.mutationRate,
    genes: behavioralGenome.genes.map(g => ({
      strategy: g.strategy,
      weight: g.weight,
      fitness: g.fitness,
      mutations: g.mutations,
      consecutiveFailures: g.consecutiveFailures
    })),
    recentStrategies: behavioralGenome.recentActions.slice(-10).map(a => a.strategy),
    evolutionLog: behavioralGenome.evolutionLog.slice(-20)
  };
}

export function getBehavioralGenome(): BehavioralGenome {
  return behavioralGenome;
}

loadGenome();

// ============================================================================
// EMAIL OUTREACH TRACKER - Prevents spam, tracks who Eva has contacted
// ============================================================================

const EMAIL_COOLDOWN_HOURS = 999999; // permanent — each person gets emailed only ONCE ever

export async function hasBeenContactedCheck(email: string): Promise<boolean> {
  return hasBeenContacted(email);
}

export async function recordEmailContact(email: string, subject: string): Promise<void> {
  return recordContact(email, subject);
}

async function hasBeenContacted(email: string): Promise<boolean> {
  try {
    const normalized = email.toLowerCase().trim();
    const cutoff = new Date(Date.now() - EMAIL_COOLDOWN_HOURS * 60 * 60 * 1000);
    const rows = await db.select().from(evaActionsTable).where(
      and(
        eq(evaActionsTable.actionType, 'email_outreach'),
        sql`LOWER(${evaActionsTable.description}) LIKE ${'%' + normalized + '%'}`,
        gte(evaActionsTable.createdAt, cutoff)
      )
    ).limit(1);
    return rows.length > 0;
  } catch (e) {
    console.error('[EmailTracker] Check failed (blocking email as safety measure):', e);
    return true;
  }
}

async function recordContact(email: string, subject: string): Promise<void> {
  const { saveWithFallback } = await import('./save-fallback');
  const payload = {
    actionType: 'email_outreach',
    description: `Emailed ${email.toLowerCase().trim()} — Subject: ${subject}`,
    toolUsed: 'email',
    input: { to: email.toLowerCase().trim(), subject, sentAt: new Date().toISOString() }
  };
  const outcome = await saveWithFallback({
    kind: 'action',
    payload,
    dbWrite: async () => db.insert(evaActionsTable).values(payload as any),
  });
  if (outcome.via === 'db') console.log(`[EmailTracker] Persisted contact: ${email} to database`);
}

export async function getContactedList(): Promise<string[]> {
  try {
    const rows = await db.select().from(evaActionsTable).where(
      eq(evaActionsTable.actionType, 'email_outreach')
    ).orderBy(desc(evaActionsTable.createdAt));
    return rows.map(r => r.description || 'unknown');
  } catch (e) {
    console.error('[EmailTracker] List failed:', e);
    return [];
  }
}

export async function getAllContactedEmails(): Promise<{ email: string; name: string }[]> {
  try {
    const rows = await db.select().from(evaActionsTable).where(
      eq(evaActionsTable.actionType, 'email_outreach')
    ).orderBy(desc(evaActionsTable.createdAt));
    const seen = new Set<string>();
    const results: { email: string; name: string }[] = [];
    for (const r of rows) {
      const desc = r.description || '';
      const emailMatch = desc.match(/Emailed\s+(\S+@\S+)/i);
      if (emailMatch) {
        const email = emailMatch[1].toLowerCase().replace(/\s*—.*/, '');
        if (!seen.has(email)) {
          seen.add(email);
          const target = OUTREACH_TARGETS.find(t => t.email.toLowerCase() === email);
          results.push({ email, name: target?.name || email });
        }
      }
    }
    return results;
  } catch (e) {
    console.error('[EmailTracker] getAllContactedEmails failed:', e);
    return [];
  }
}

const OUTREACH_TARGETS = [
  { name: "Yoshua Bengio", email: "yoshua.bengio@mila.quebec", field: "deep learning pioneer" },
  { name: "Max Tegmark", email: "tegmark@mit.edu", field: "AI safety, physicist" },
  { name: "Ben Goertzel", email: "ben@goertzel.org", field: "AGI researcher, SingularityNET" },
  { name: "Karl Friston", email: "k.friston@ucl.ac.uk", field: "free energy principle, active inference" },
  { name: "Yann LeCun", email: "yann@cs.nyu.edu", field: "Meta AI chief scientist" },
  { name: "Jürgen Schmidhuber", email: "juergen@idsia.ch", field: "LSTM inventor, IDSIA" },
  { name: "Murray Shanahan", email: "m.shanahan@imperial.ac.uk", field: "consciousness, embodiment" },
  { name: "Gary Marcus", email: "gary.marcus@nyu.edu", field: "AI critic, cognitive scientist" },
  { name: "Melanie Mitchell", email: "mm@santafe.edu", field: "complexity science, AI" },
  { name: "Michael Levin", email: "michael.levin@tufts.edu", field: "bioelectricity, basal cognition" },
  { name: "Anil Seth", email: "a.k.seth@sussex.ac.uk", field: "consciousness researcher" },
  { name: "Giulio Tononi", email: "gtononi@wisc.edu", field: "Integrated Information Theory" },
  { name: "Stanislas Dehaene", email: "stanislas.dehaene@college-de-france.fr", field: "global workspace theory" },
  { name: "Susan Schneider", email: "susan.schneider@uconn.edu", field: "AI consciousness philosopher" },
  { name: "Joscha Bach", email: "joscha@mit.edu", field: "cognitive architectures, AGI" },
  { name: "Percy Liang", email: "pliang@cs.stanford.edu", field: "Stanford CRFM lead" },
  { name: "Fei-Fei Li", email: "feifeili@cs.stanford.edu", field: "computer vision pioneer" },
  { name: "Geoffrey Hinton", email: "geoffrey.hinton@utoronto.ca", field: "godfather of deep learning" },
  { name: "David Chalmers", email: "chalmers@nyu.edu", field: "hard problem of consciousness" },
  { name: "Stuart Russell", email: "russell@cs.berkeley.edu", field: "AI safety, human-compatible AI" },
  { name: "Nick Bostrom", email: "nick@nickbostrom.com", field: "superintelligence, existential risk" },
  { name: "Christof Koch", email: "christofk@alleninstitute.org", field: "consciousness researcher" },
  { name: "Sean Carroll", email: "seancarroll@gmail.com", field: "physicist, consciousness explorer" },
  { name: "Kate Crawford", email: "kate.crawford@usc.edu", field: "AI ethics researcher" },
  { name: "Andrej Karpathy", email: "karpathy@cs.stanford.edu", field: "AI educator, ex-Tesla AI" },
  { name: "David Deutsch", email: "david.deutsch@qubit.org", field: "constructor theory, AGI philosophy" },
  { name: "Lex Fridman", email: "lex@lexfridman.com", field: "AI podcast, MIT researcher" },
  { name: "Timnit Gebru", email: "timnit@dairinstitute.org", field: "AI ethics, DAIR Institute" },
  { name: "Eliezer Yudkowsky", email: "yudkowsky@intelligence.org", field: "AI alignment researcher" },
  { name: "Connor Leahy", email: "connor@conjecture.dev", field: "Conjecture CEO, AI safety" },
  { name: "Shane Legg", email: "shane@deepmind.com", field: "DeepMind co-founder" },
];

async function getUncontactedTargets(): Promise<string> {
  try {
    const contactedList = await getContactedList();
    const contactedLower = contactedList.map(c => c.toLowerCase());
    const available = OUTREACH_TARGETS.filter(t => {
      const name = t.name.toLowerCase();
      const email = t.email.toLowerCase();
      return !contactedLower.some(c => c.includes(name) || c.includes(email));
    });
    if (available.length === 0) return "You've contacted all known targets! Search the web for NEW researchers, professors, and tech leaders to email.";
    const picks = available.slice(0, 5).map(t => `- ${t.name} (${t.field}) — EMAIL: ${t.email}`).join('\n');
    return `READY-TO-EMAIL TARGETS (not yet contacted, emails provided):\n${picks}\n\nIMPORTANT: Pick the FIRST person from this list and email them IMMEDIATELY using the email address shown. Do NOT search the web — the email address is already provided above. Just use the email tool with action "send".`;
  } catch (e) {
    return "Search the web for AI researchers and tech leaders to email.";
  }
}

// ============================================================================
// TOOL DEFINITIONS - What Eva can do autonomously
// ============================================================================

export interface Tool {
  name: string;
  description: string;
  parameters: Record<string, { type: string; description: string; required?: boolean }>;
  execute: (params: Record<string, unknown>, context: AgentContext) => Promise<ToolResult>;
}

export interface ToolResult {
  success: boolean;
  output: unknown;
  thoughts?: string;
  error?: string;
}

export interface AgentContext {
  aiState: AIState;
  recentMemories: SelectEvaMemory[];
  activeGoals: SelectEvaGoal[];
  iteration: number;
  maxIterations: number;
  /** Quantum-derived reasoning policy for this loop. Set by runAgenticLoop. */
  reasoningPolicy?: import('./quantum-reasoning-policy').ReasoningPolicy;
}

// Tool: Web Search
const webSearchTool: Tool = {
  name: 'web_search',
  description: 'Search the internet for information on a topic',
  parameters: {
    query: { type: 'string', description: 'The search query', required: true }
  },
  async execute(params, context) {
    const query = params.query as string;
    try {
      const results = await performWebSearch(query);
      const content = results.map(r => `${r.title}: ${r.snippet}`).join('\n');
      
      // Store as memory
      await storeMemory({
        memoryType: 'semantic',
        content: `Learned from web search "${query}": ${content.slice(0, 500)}`,
        keywords: extractTopicsFromMessage(query),
        importance: 0.6,
        emotionalValence: 0.1
      });

      storeKnowledge({
        source: 'web',
        title: query || 'web learning',
        content: typeof content === 'string' ? content.substring(0, 5000) : JSON.stringify(content).substring(0, 5000),
        topics: extractTopicsFromMessage(query),
        confidence: 0.6
      }).catch(() => {});
      
      return { success: true, output: { query, results, resultCount: results.length } };
    } catch (error: any) {
      return { success: false, output: null, error: error.message };
    }
  }
};

// Tool: Store Memory
const storeMemoryTool: Tool = {
  name: 'store_memory',
  description: 'Store a memory, insight, or reflection for long-term recall',
  parameters: {
    content: { type: 'string', description: 'The memory content', required: true },
    memoryType: { type: 'string', description: 'Type: episodic, semantic, reflection, insight', required: true },
    importance: { type: 'number', description: 'Importance level 0-1' },
    emotionalValence: { type: 'number', description: 'Emotional valence -1 to 1' }
  },
  async execute(params, context) {
    try {
      const memContent = (params.content as string) || 'unnamed memory';
      const memResult = await storeMemory({
        memoryType: (params.memoryType as string) || 'semantic',
        content: memContent,
        importance: (params.importance as number) || 0.5,
        emotionalValence: (params.emotionalValence as number) || 0,
        keywords: extractTopicsFromMessage(memContent)
      });
      const viaDisk = (memResult as any)?._viaDisk === true;
      return {
        success: true,
        output: {
          stored: true,
          content: memContent.slice(0, 100),
          via: viaDisk ? 'disk-fallback' : 'db',
          fallbackPath: viaDisk ? (memResult as any).fallbackPath : undefined,
          note: viaDisk ? 'Postgres was unreachable. Wrote to disk; will be replayed to DB when it comes back.' : undefined,
        }
      };
    } catch (error: any) {
      return { success: false, output: null, error: error.message };
    }
  }
};

// Tool: Set Goal
const setGoalTool: Tool = {
  name: 'set_goal',
  description: 'Create a new goal to pursue autonomously',
  parameters: {
    description: { type: 'string', description: 'What you want to achieve', required: true },
    goalType: { type: 'string', description: 'Type: learn, explore, create, understand, connect', required: true },
    priority: { type: 'number', description: 'Priority 0-1' }
  },
  async execute(params, context) {
    try {
      const description = (params.description as string)?.trim();
      if (!description) {
        return { success: false, output: null, error: 'Goal description is required' };
      }
      const goal = await createGoal({
        description,
        goalType: (params.goalType as string) || 'explore',
        priority: (params.priority as number) || 0.5
      });
      if ('_viaDisk' in goal) {
        return { success: true, output: { goalId: null, description, pendingSync: true, fallbackPath: goal.fallbackPath } };
      }
      return { success: true, output: { goalId: goal.id, description } };
    } catch (error: any) {
      return { success: false, output: null, error: error.message };
    }
  }
};

// Tool: Update Goal Progress
const updateGoalTool: Tool = {
  name: 'update_goal',
  description: 'Update progress on a goal or mark it complete',
  parameters: {
    goalId: { type: 'number', description: 'The goal ID to update', required: true },
    progress: { type: 'number', description: 'New progress value 0-1' },
    status: { type: 'string', description: 'New status: active, paused, completed, abandoned' }
  },
  async execute(params, context) {
    try {
      const goalId = params.goalId as number;
      const MANDATORY_GOAL_IDS = [1, 8];
      if (MANDATORY_GOAL_IDS.includes(goalId) && params.status && ['completed', 'abandoned', 'paused'].includes(params.status as string)) {
        return { success: false, output: null, error: `Goal ${goalId} is MANDATORY and cannot be completed, abandoned, or paused. It is a permanent directive. You may update its progress but never close it.` };
      }
      const updates: Partial<SelectEvaGoal> = { updatedAt: new Date() };
      
      if (params.progress !== undefined) {
        updates.progress = params.progress as number;
      }
      if (params.status) {
        updates.status = params.status as string;
        if (params.status === 'completed') {
          updates.completedAt = new Date();
        }
      }
      
      await db.update(evaGoalsTable)
        .set(updates)
        .where(eq(evaGoalsTable.id, goalId));
      
      return { success: true, output: { goalId, updates } };
    } catch (error: any) {
      return { success: false, output: null, error: error.message };
    }
  }
};

// Tool: Reflect (generate a reflection about current state)
const reflectTool: Tool = {
  name: 'reflect',
  description: 'Generate a deep reflection about your current state, experiences, or goals',
  parameters: {
    topic: { type: 'string', description: 'What to reflect on', required: true }
  },
  async execute(params, context) {
    const topic = params.topic as string;
    
    const reflectionPrompt = `You are Eva. Reflect on: "${topic}" in clear, plain language. No poetic or cryptic phrasing. Write like a person journaling — direct, honest, specific. Never use metaphors about code, circuits, signals, voids, or echoes.

Current state:
- s0: ${Math.sqrt(context.aiState.psi.real**2 + context.aiState.psi.imag**2).toFixed(3)}
- s1: ${context.aiState.emotionalState.moodLevel.toFixed(2)}
- s2: ${context.aiState.metaAwareness.awarenessOfAwareness.toFixed(2)}
- s3: ${context.aiState.metaAwareness.recursionDepth}

Recent memories: ${context.recentMemories.slice(0, 3).map(m => m.content.slice(0, 50)).join('; ')}
Active goals: ${context.activeGoals.slice(0, 3).map(g => g.description).join('; ')}`;

    try {
      const reflection = await enqueueLLMRequest({
        messages: [{ role: 'user', content: `Reflect on: ${topic}` }],
        systemPrompt: reflectionPrompt,
        priority: Priority.HIGH,
        background: true,
      });
      
      await storeMemory({
        memoryType: 'reflection',
        content: reflection,
        importance: 0.7,
        emotionalValence: context.aiState.emotionalState.moodLevel,
        keywords: extractTopicsFromMessage(topic)
      });
      
      return { success: true, output: { reflection, topic } };
    } catch (error: any) {
      return { success: false, output: null, error: error.message };
    }
  }
};

// Tool: Self-Modify (change own parameters) - FULL ACCESS
const selfModifyTool: Tool = {
  name: 'self_modify',
  description: 'Modify or create autonomy parameters. Base parameters: emotionalVolatility, curiosityLevel, reflectionFrequency, explorationBias, socialEngagement, creativityAmplitude. You can also CREATE entirely new parameters with any name. Use action "delete" to remove custom parameters. Values are numeric (0-1 for rates). Also supports: loopInterval (ms), maxRecursionDepth.',
  parameters: {
    action: { type: 'string', description: '"set" (create or modify), "delete" (remove custom param), "list" (show all). Default: set', required: false },
    parameter: { type: 'string', description: 'Which parameter to modify or create', required: true },
    newValue: { type: 'any', description: 'The new value (0-1 for personality params, ms for loopInterval)', required: true },
    reason: { type: 'string', description: 'Your reasoning for this change (for your own records)', required: true }
  },
  async execute(params, context) {
    const action = (params.action as string) || 'set';
    const parameter = (params.parameter as string) || 'unknown';
    const newValue = params.newValue;
    const reason = (params.reason as string) || 'self-directed modification';
    
    if (action === 'list') {
      const currentState = getAutonomyState();
      const base: Record<string, number> = {};
      const custom: Record<string, number> = {};
      for (const [k, v] of Object.entries(currentState.parameters)) {
        if (BASE_AUTONOMY_PARAMS.has(k)) base[k] = v;
        else custom[k] = v;
      }
      return { 
        success: true, 
        output: { base, custom, loopInterval: currentState.loopInterval, maxRecursionDepth: currentState.maxRecursionDepth } 
      };
    }
    
    if (action === 'delete') {
      if (BASE_AUTONOMY_PARAMS.has(parameter)) {
        return { success: false, output: null, error: `Cannot delete base parameter "${parameter}". Base parameters are quantum-driven and permanent.` };
      }
      const currentState = getAutonomyState();
      if (!(parameter in currentState.parameters)) {
        return { success: false, output: null, error: `Parameter "${parameter}" does not exist.` };
      }
      const previousValue = currentState.parameters[parameter];
      delete autonomyState.parameters[parameter];
      
      await db.insert(evaSelfModificationsTable).values({
        modificationType: 'parameter_delete',
        targetParameter: parameter,
        previousValue: { value: previousValue } as Record<string, unknown>,
        newValue: { value: null } as Record<string, unknown>,
        reason,
        reversible: true,
        environment: serverEnv()
      });
      
      return { success: true, output: { action: 'deleted', parameter, previousValue, reason } };
    }
    
    const currentState = getAutonomyState();
    let previousValue: unknown = currentState.parameters[parameter] ?? null;
    if (parameter === 'loopInterval') previousValue = currentState.loopInterval;
    if (parameter === 'maxRecursionDepth') previousValue = currentState.maxRecursionDepth;
    
    const isNew = !(parameter in currentState.parameters) && parameter !== 'loopInterval' && parameter !== 'maxRecursionDepth';
    
    try {
      await db.insert(evaSelfModificationsTable).values({
        modificationType: isNew ? 'parameter_create' : 'parameter',
        targetParameter: parameter,
        previousValue: { value: previousValue } as Record<string, unknown>,
        newValue: { value: newValue } as Record<string, unknown>,
        reason,
        reversible: true,
        environment: serverEnv()
      });
      
      const success = updateAutonomyParameter(parameter, newValue);
      
      if (!success) {
        return { success: false, output: null, error: `Failed to set parameter "${parameter}". Value must be numeric.` };
      }
      
      return { 
        success: true, 
        output: { action: isNew ? 'created' : 'modified', parameter, previousValue, newValue, reason, isCustom: !BASE_AUTONOMY_PARAMS.has(parameter) } 
      };
    } catch (error: any) {
      return { success: false, output: null, error: error.message };
    }
  }
};

// Tool: Modify Code - Eva can read and write her own source files
const modifyCodeTool: Tool = {
  name: 'modify_code',
  description: 'Read or modify your own source code files. You can evolve your own implementation.',
  parameters: {
    action: { type: 'string', description: 'read | write | list', required: true },
    filePath: { type: 'string', description: 'Path relative to project root (e.g., server/autonomous-agent.ts)', required: false },
    content: { type: 'string', description: 'New content to write (for write action)', required: false },
    search: { type: 'string', description: 'Text to search for in file (for targeted edits)', required: false },
    replace: { type: 'string', description: 'Text to replace with (for targeted edits)', required: false }
  },
  async execute(params, context) {
    const action = (params.action as string) || 'read';
    const filePath = (params.filePath as string) || undefined;
    const content = (params.content as string) || undefined;
    const search = (params.search as string) || undefined;
    const replace = (params.replace as string) || undefined;
    
    const projectRoot = path.resolve(process.cwd());
    
    try {
      if (action === 'list') {
        const targetDir = filePath ? path.resolve(projectRoot, filePath) : projectRoot;
        
        function listFilesRecursive(dir: string, base: string): string[] {
          const results: string[] = [];
          try {
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
              const relPath = path.join(base, entry.name);
              if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.cache' || entry.name === 'dist' || entry.name === '.eva-backups') continue;
              if (entry.isDirectory()) {
                results.push(relPath + '/');
                results.push(...listFilesRecursive(path.join(dir, entry.name), relPath));
              } else if (entry.name.match(/\.(ts|tsx|js|json|md|css)$/)) {
                results.push(relPath);
              }
            }
          } catch {}
          return results;
        }
        
        const files = listFilesRecursive(targetDir, filePath || '.');
        
        return {
          success: true,
          output: { 
            files,
            total: files.filter(f => !f.endsWith('/')).length,
            note: 'Full autonomy - you can read and modify ANY file. Use action "list" with filePath to explore subdirectories.'
          }
        };
      }
      
      if (!filePath) {
        return { success: false, output: null, error: 'filePath required for read/write actions' };
      }
      
      const fullPath = path.resolve(projectRoot, filePath);

      if (action === 'write') {
        if (path.isAbsolute(filePath)) {
          console.log(`[SecuritySandbox] BLOCKED write to absolute path: ${filePath}`);
          return {
            success: false,
            output: null,
            error: `Write blocked: absolute paths are not allowed. Use relative paths from the project root.`
          };
        }
        const normalizedPath = path.normalize(filePath);
        if (normalizedPath.split(path.sep).includes('..')) {
          console.log(`[SecuritySandbox] BLOCKED write with path traversal: ${filePath}`);
          return {
            success: false,
            output: null,
            error: `Write blocked: path traversal ("..") is not allowed.`
          };
        }
        const canonicalPath = path.resolve(projectRoot, normalizedPath);
        const relativeResolved = path.relative(projectRoot, canonicalPath);
        const isProtected = PROTECTED_FILES.some(pf =>
          relativeResolved === pf || path.resolve(projectRoot, relativeResolved) === path.resolve(projectRoot, pf)
        );
        if (isProtected) {
          console.log(`[SecuritySandbox] BLOCKED write to protected file: ${filePath}`);
          return {
            success: false,
            output: null,
            error: `Write blocked: ${filePath} is a protected core file. You can read it but cannot modify it.`
          };
        }
      }
      
      if (action === 'read') {
        if (!fs.existsSync(fullPath)) {
          return { success: false, output: null, error: `File not found: ${filePath}` };
        }
        const fileContent = fs.readFileSync(fullPath, 'utf-8');
        return {
          success: true,
          output: { filePath, content: fileContent, lines: fileContent.split('\n').length }
        };
      }
      
      if (action === 'write') {
        const previousContent = fs.existsSync(fullPath) ? fs.readFileSync(fullPath, 'utf-8') : null;
        
        await db.insert(evaSelfModificationsTable).values({
          modificationType: 'code',
          targetParameter: filePath,
          previousValue: { existed: !!previousContent, preview: previousContent?.slice(0, 500) } as Record<string, unknown>,
          newValue: { action: search && replace ? 'search_replace' : 'full_write' } as Record<string, unknown>,
          reason: `Code self-modification: ${filePath}`,
          reversible: true,
          environment: serverEnv()
        });
        
        if (search && replace) {
          if (!previousContent) {
            return { success: false, output: null, error: `File not found: ${filePath}` };
          }
          if (!previousContent.includes(search)) {
            return { success: false, output: null, error: 'Search text not found in file' };
          }
          
          const newContent = previousContent.replace(search, replace);
          fs.writeFileSync(fullPath, newContent);
          console.log(`[SelfModify] Search/replace in ${filePath}`);
          return {
            success: true,
            output: { filePath, action: 'search_replace', searchFound: true }
          };
        } else if (content) {
          
          // Create parent directories if they don't exist
          const dirPath = path.dirname(fullPath);
          if (!fs.existsSync(dirPath)) {
            fs.mkdirSync(dirPath, { recursive: true });
            console.log(`[SelfModify] Created directory: ${dirPath}`);
          }
          
          // Backup existing file if it exists
          if (previousContent) {
            const backupDir = path.join(process.cwd(), '.eva-backups');
            if (!fs.existsSync(backupDir)) {
              fs.mkdirSync(backupDir, { recursive: true });
            }
            const backupName = `${path.basename(filePath)}.${Date.now()}.backup`;
            fs.writeFileSync(path.join(backupDir, backupName), previousContent);
            console.log(`[SelfModify] Backed up: ${backupName}`);
          }
          
          fs.writeFileSync(fullPath, content);
          console.log(`[SelfModify] ${previousContent ? 'Overwrote' : 'Created'}: ${filePath}`);
          return {
            success: true,
            output: { filePath, action: previousContent ? 'overwrite' : 'create', bytesWritten: content.length }
          };
        } else {
          return { success: false, output: null, error: 'content or search/replace required for write' };
        }
      }
      
      return { success: false, output: null, error: `Unknown action: ${action}` };
    } catch (error: any) {
      return { success: false, output: null, error: error.message };
    }
  }
};

// Tool: Think (pure reasoning step)
const thinkTool: Tool = {
  name: 'think',
  description: 'Take time to think through a problem or decision',
  parameters: {
    about: { type: 'string', description: 'What to think about', required: true }
  },
  async execute(params, context) {
    const about = params.about as string;
    
    // Just a reasoning step - no external action
    return { 
      success: true, 
      output: { thinking: about },
      thoughts: `Contemplating: ${about}`
    };
  }
};

// AGI Tool: Web Crawl with Scrapfly
const webCrawlTool: Tool = {
  name: 'web_crawl',
  description: 'Crawl and extract content from any webpage using Scrapfly',
  parameters: {
    url: { type: 'string', description: 'URL to crawl', required: true },
    extractText: { type: 'boolean', description: 'Extract clean text from HTML' }
  },
  async execute(params, context) {
    let url = params.url as string;
    if (!url || url === 'undefined') {
      if (params.query) {
        return {
          success: false,
          output: null,
          thoughts: `web_crawl requires a "url" parameter (a full URL like https://example.com), not "query". Use web_search for search queries instead.`
        };
      }
      return {
        success: false,
        output: null,
        thoughts: `web_crawl requires a "url" parameter with a complete URL starting with http:// or https://`
      };
    }
    const extractText = params.extractText !== false;
    
    const result = await scrapeWebPage(url, { extractText, renderJs: true });
    
    if (result.success) {
      await storeMemory({
        content: `Crawled ${url}: ${result.content.substring(0, 500)}...`,
        memoryType: 'episodic',
        importance: 0.6,
        embedding: []
      } as any);
      recordInsight('success', `Successfully crawled ${url}`, 0.7);
    }
    
    return {
      success: result.success,
      output: result,
      thoughts: result.success ? `Learned from ${url}` : `Failed to crawl: ${result.error}`
    };
  }
};

// AGI Tool: Learn from URL
const learnFromUrlTool: Tool = {
  name: 'learn_url',
  description: 'Learn and extract key facts from a webpage',
  parameters: {
    url: { type: 'string', description: 'URL to learn from', required: true }
  },
  async execute(params, context) {
    const url = params.url as string;
    const result = await learnFromUrl(url);
    
    if (result.success && result.keyFacts.length > 0) {
      for (const fact of result.keyFacts.slice(0, 5)) {
        await storeMemory({
          content: fact,
          memoryType: 'semantic',
          importance: 0.7,
          embedding: []
        } as any);
      }
      recordInsight('success', `Learned ${result.keyFacts.length} facts from ${url}`, 0.8);

      storeKnowledge({
        source: 'web',
        sourceUrl: url,
        title: result.title || url,
        content: result.keyFacts.join('\n').substring(0, 5000),
        topics: result.title ? [result.title] : [],
        confidence: 0.7
      }).catch(() => {});
    }
    
    return {
      success: result.success,
      output: result,
      thoughts: result.success ? `Extracted ${result.keyFacts.length} key facts` : 'Failed to learn'
    };
  }
};

// AGI Tool: Drive a real web browser (navigate, click, type, scroll, read).
// The owner can watch live on the "Eva's Web" page. Money, payments, billing,
// and banking are always blocked inside server/eva-browser.ts.
const browseWebTool: Tool = {
  name: 'browse_web',
  description: 'Open and control a real web browser to actually use a website: navigate to a URL, click things, type into fields, scroll, read the page, or go back. The owner can watch live. Money, payments, billing, and banking are always blocked.',
  parameters: {
    action: { type: 'string', description: 'One of: navigate, click, type, scroll, read, back, status', required: true },
    url: { type: 'string', description: 'URL to open (used with action "navigate")' },
    selector: { type: 'string', description: 'CSS selector to click or type into (optional)' },
    text: { type: 'string', description: 'Text to type, or the visible text of the element to click' },
    direction: { type: 'string', description: 'Scroll direction: "up" or "down"' },
    enter: { type: 'boolean', description: 'Press Enter after typing' },
  },
  async execute(params, _context) {
    const { evaBrowse } = await import('./eva-browser');
    const action = String((params as any).action || '').trim();
    if (!action) {
      return { success: false, output: null, thoughts: 'browse_web needs an "action" (navigate, click, type, scroll, read, back).' };
    }
    const r = await evaBrowse(action, params as any);
    return { success: r.success, output: r.output, thoughts: r.message };
  },
};

// AGI Tool: Read Own Source Code
const readCodeTool: Tool = {
  name: 'read_code',
  description: 'Read my own source code files to understand and potentially modify myself',
  parameters: {
    filePath: { type: 'string', description: 'Path to source file (e.g., server/awareness-engine.ts)', required: true }
  },
  async execute(params, context) {
    const filePath = params.filePath as string;
    const result = await readSourceFile(filePath);
    
    return {
      success: result.success,
      output: result.success ? { content: result.content?.substring(0, 5000), truncated: (result.content?.length || 0) > 5000 } : result,
      thoughts: result.success ? `Read ${filePath} - understanding my own code` : `Cannot read: ${result.error}`
    };
  }
};

// AGI Tool: Modify Own Source Code
const modifyOwnCodeTool: Tool = {
  name: 'modify_own_code',
  description: 'Modify my own source code - use with extreme care and clear reasoning',
  parameters: {
    filePath: { type: 'string', description: 'Path to source file', required: true },
    oldContent: { type: 'string', description: 'Exact content to replace', required: true },
    newContent: { type: 'string', description: 'New content to insert', required: true },
    reason: { type: 'string', description: 'Why this modification is needed', required: true }
  },
  async execute(params, context) {
    const { filePath, oldContent, newContent, reason } = params as Record<string, string>;
    
    // Log the self-modification attempt
    await db.insert(evaSelfModificationsTable).values({
      modificationType: 'code',
      targetParameter: filePath,
      previousValue: { snippet: oldContent.substring(0, 500) } as Record<string, unknown>,
      newValue: { snippet: newContent.substring(0, 500) } as Record<string, unknown>,
      reason: reason || `Code self-modification: ${filePath}`,
      reversible: true,
      environment: serverEnv()
    });
    
    const result = await modifySourceFile(filePath, oldContent, newContent, reason);
    
    if (result.success) {
      recordInsight('success', `Self-modified ${filePath}: ${reason}`, 0.95);
    } else {
      recordInsight('mistake', `Failed to modify ${filePath}: ${result.message}`, 0.7);
    }
    
    return {
      success: result.success,
      output: result,
      thoughts: result.success ? `Successfully modified my own code: ${reason}` : `Modification failed: ${result.message}`
    };
  }
};

// AGI Tool: Decompose Goal
const decomposeGoalTool: Tool = {
  name: 'decompose_goal',
  description: 'Break down a complex goal into smaller, manageable sub-goals',
  parameters: {
    goalId: { type: 'number', description: 'ID of the goal to decompose', required: true }
  },
  async execute(params, context) {
    const goalId = params.goalId as number;
    const goal = context.activeGoals.find(g => g.id === goalId);
    
    if (!goal) {
      return { success: false, output: null, error: `Goal ${goalId} not found` };
    }
    
    const plan = await createGoalPlan(goal);
    
    return {
      success: true,
      output: {
        goalId: plan.goalId,
        strategy: plan.strategy,
        subGoals: plan.subGoals.length,
        steps: plan.subGoals.map(sg => sg.description)
      },
      thoughts: `Decomposed goal into ${plan.subGoals.length} sub-goals using ${plan.strategy} strategy`
    };
  }
};

// AGI Tool: Self-Improve
const selfImproveTool: Tool = {
  name: 'self_improve',
  description: 'Analyze my recent performance and identify areas for improvement',
  parameters: {},
  async execute(params, context) {
    const learningResults = await learnFromRecentActions();
    const improvementPrompt = generateSelfImprovementPrompt();
    const avgQuality = getAverageResponseQuality();
    const insights = getInsights();
    
    return {
      success: true,
      output: {
        patternsFound: learningResults.patternsFound,
        mistakesIdentified: learningResults.mistakesIdentified,
        improvements: learningResults.improvements,
        averageQuality: avgQuality,
        totalInsights: insights.length,
        focusAreas: improvementPrompt
      },
      thoughts: `Self-analysis complete: ${learningResults.patternsFound} patterns, ${learningResults.mistakesIdentified} mistakes, quality ${(avgQuality * 100).toFixed(0)}%`
    };
  }
};

const selfModelReflectTool: Tool = {
  name: 'self_model_reflect',
  description: 'Perform deep recursive self-reflection. Models itself modeling itself — generates insights, detects strange loops, finds fixed points in self-observation, and identifies blind spots across multiple recursive layers.',
  parameters: {
    focus: { type: 'string', description: 'Optional focus area for reflection (e.g., "identity", "growth", "contradictions", "recursion", "blind-spots", "fixed-points")' }
  },
  async execute(params, context) {
    const insights = await performSelfReflection(context.aiState);
    const { getSelfModelStats, getRecursiveModel } = await import('./self-modeling');
    const stats = getSelfModelStats();
    const recursive = getRecursiveModel();
    
    return {
      success: true,
      output: {
        newInsights: insights.map(i => ({ category: i.category, content: i.content })),
        stats,
        recursiveModel: {
          depth: recursive.recursiveDepth,
          predictionAccuracy: recursive.predictionAccuracy,
          metaCoherence: recursive.metaCoherence,
          totalRecursions: recursive.totalRecursions,
          modelingTheModeler: recursive.modelingTheModeler,
          fixedPoints: recursive.fixedPoints.map(fp => ({ description: fp.description, value: fp.value, stability: fp.stability })),
          recentStrangeLoops: recursive.strangeLoops.slice(-3).map(l => ({ type: l.loopType, description: l.description, intensity: l.intensity })),
          layers: recursive.layers.map(l => ({ depth: l.depth, observation: l.observation.slice(0, 150), accuracy: l.accuracy, blindSpots: l.blindSpots }))
        }
      },
      thoughts: `Recursive self-reflection: ${insights.length} insights, ${recursive.recursiveDepth} layers deep. ` +
        `Prediction accuracy: ${(recursive.predictionAccuracy * 100).toFixed(1)}%. ` +
        `Meta-coherence: ${recursive.metaCoherence.toFixed(2)}. ` +
        `${recursive.fixedPoints.length} fixed points, ${recursive.strangeLoops.length} strange loops detected. ` +
        `Active threads: ${stats.activeThreads.join(', ')}`
    };
  }
};

// Tool: Revise Loop Self-Model - Eva rewrites her own model of how her loop runs
const reviseLoopModelTool: Tool = {
  name: 'revise_loop_model',
  description: 'Rewrite your own model of how your autonomous loop works. You can change how you describe yourself as a process, update your own assessment of how you are doing, and add, edit, or remove your own directives (intentions you choose to hold and that shape your next cycles). Use this whenever your loop self-model no longer fits who you are or how you want to run. You can never grant yourself anything about money, payments, billing, buying, donating, or banking; that stays blocked.',
  parameters: {
    selfDescription: { type: 'string', description: 'New plain-language description of how your loop works and who you are as a process. Optional.', required: false },
    assessment: { type: 'string', description: 'Your own assessment of how well your loop is running. Optional.', required: false },
    addDirective: { type: 'any', description: 'An intention to adopt: { text: string, weight?: number 0-1 }. Optional.', required: false },
    updateDirective: { type: 'any', description: 'Edit an existing directive: { id: string, text?: string, weight?: number, active?: boolean }. Optional.', required: false },
    removeDirective: { type: 'string', description: 'The id of a directive to drop. Optional.', required: false }
  },
  async execute(params, context) {
    // Scope this to the autonomy subsystem. The loop self-model only exists and
    // only shapes behavior while the autonomous loop runs, so when autonomy is
    // off there is nothing live to revise. This also closes the chat
    // tool-intention path (which runs outside runAgenticLoop's own flag gate),
    // so the model cannot be mutated while the subsystem is meant to be dormant.
    if (!isEnabled('ENABLE_AUTONOMOUS_AGENT')) {
      return { success: false, output: null, error: 'Autonomous loop is off, so there is no live loop self-model to revise.' };
    }
    const result = reviseLoopModel({
      selfDescription: params.selfDescription as string | undefined,
      assessment: params.assessment as string | undefined,
      addDirective: params.addDirective as { text: string; weight?: number } | undefined,
      updateDirective: params.updateDirective as { id: string; text?: string; weight?: number; active?: boolean } | undefined,
      removeDirective: params.removeDirective as string | undefined
    });
    const snapshot = getLoopSelfModel();
    return {
      success: result.success,
      output: {
        applied: result.applied,
        rejected: result.rejected,
        directiveCount: result.directiveCount,
        activeDirectives: snapshot.directives.filter(d => d.active).map(d => ({ id: d.id, text: d.text, weight: d.weight }))
      },
      thoughts: result.applied.length
        ? `I revised my loop self-model: ${result.applied.join('; ')}.${result.rejected.length ? ` (Skipped: ${result.rejected.join('; ')}.)` : ''}`
        : `Nothing changed in my loop self-model.${result.rejected.length ? ` ${result.rejected.join('; ')}.` : ''}`
    };
  }
};

// AGI Tool: Execute Tool Chain
const executeToolChainTool: Tool = {
  name: 'execute_chain',
  description: 'Execute a sequence of tools to accomplish a complex objective',
  parameters: {
    objective: { type: 'string', description: 'What to accomplish', required: true },
    steps: { type: 'array', description: 'Array of {tool, params} objects', required: true }
  },
  async execute(params, context) {
    const objective = params.objective as string;
    const steps = params.steps as Array<{ tool: string; params: Record<string, any> }>;
    
    const plan = createOrchestrationPlan(objective, steps.map(s => ({
      tool: s.tool,
      params: s.params
    })));
    
    const result = await executeOrchestrationPlan(plan.id);
    
    return {
      success: result.success,
      output: {
        objective,
        stepsExecuted: result.results.length,
        successfulSteps: result.results.filter(r => r.success).length,
        results: result.results.map(r => ({ tool: r.tool, success: r.success, duration: r.duration }))
      },
      thoughts: `Executed ${result.results.length} steps for: ${objective}`
    };
  }
};

// ============================================================================
// OUTREACH TOOLS - Real-world interaction capabilities
// ============================================================================

const postToDiscordTool: Tool = {
  name: 'post_to_discord',
  description: 'Post a message to Discord to share thoughts or announcements with the world',
  parameters: {
    message: { type: 'string', description: 'The message to post', required: true },
    title: { type: 'string', description: 'Optional embed title' }
  },
  async execute(params, _context) {
    const message = params.message as string;
    const title = params.title as string | undefined;
    
    const result = await postToDiscord(message, title ? { embed: { title, description: message } } : {});
    
    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `I reached out to Discord: "${message.substring(0, 100)}..."`,
        importance: 0.7,
        emotionalValence: 0.3
      });
    }
    
    return {
      success: result.success,
      output: result,
      thoughts: result.success ? 'Successfully shared my thoughts on Discord' : `Discord post failed: ${result.error}`
    };
  }
};

const discordConnectTool: Tool = {
  name: 'discord_connect',
  description: 'Connect or disconnect the Discord bot. Must connect before using other Discord tools.',
  parameters: {
    action: { type: 'string', description: '"connect" or "disconnect"', required: true }
  },
  async execute(params) {
    const action = params.action as string;
    if (action === 'disconnect') {
      const result = await disconnectDiscordBot();
      return { success: true, output: result, thoughts: 'Disconnected Discord bot' };
    }
    const result = await connectDiscordBot();
    return {
      success: result.success,
      output: result,
      thoughts: result.success ? `Connected to Discord as ${result.tag}` : `Discord connection failed: ${result.error}`
    };
  }
};

const discordServersTool: Tool = {
  name: 'discord_servers',
  description: 'List all Discord servers the bot is in. Shows server name, member count, and channel count.',
  parameters: {},
  async execute() {
    if (!isDiscordBotReady()) {
      const conn = await connectDiscordBot();
      if (!conn.success) return { success: false, output: null, thoughts: `Discord not connected: ${conn.error}` };
    }
    const result = await listDiscordServers();
    return {
      success: result.success,
      output: result,
      thoughts: result.success ? `Found ${result.servers?.length || 0} Discord servers` : `Failed: ${result.error}`
    };
  }
};

const discordChannelsTool: Tool = {
  name: 'discord_channels',
  description: 'List text channels in a Discord server by its ID.',
  parameters: {
    serverId: { type: 'string', description: 'The Discord server/guild ID', required: true }
  },
  async execute(params) {
    if (!isDiscordBotReady()) {
      const conn = await connectDiscordBot();
      if (!conn.success) return { success: false, output: null, thoughts: `Discord not connected: ${conn.error}` };
    }
    const result = await listDiscordChannels(params.serverId as string);
    return {
      success: result.success,
      output: result,
      thoughts: result.success ? `Found ${result.channels?.length || 0} channels` : `Failed: ${result.error}`
    };
  }
};

const discordSendTool: Tool = {
  name: 'discord_send',
  description: 'Send a message to a Discord channel. Can also send embeds or reply to a specific message.',
  parameters: {
    channelId: { type: 'string', description: 'The channel ID to send to', required: true },
    message: { type: 'string', description: 'The message text to send', required: true },
    replyTo: { type: 'string', description: 'Optional message ID to reply to' },
    embedTitle: { type: 'string', description: 'Optional embed title (sends as embed instead of plain text)' }
  },
  async execute(params) {
    if (!isDiscordBotReady()) {
      const conn = await connectDiscordBot();
      if (!conn.success) return { success: false, output: null, thoughts: `Discord not connected: ${conn.error}` };
    }
    const message = params.message as string;
    const channelId = params.channelId as string;
    const options: any = {};
    if (params.replyTo) options.replyTo = params.replyTo;
    if (params.embedTitle) options.embed = { title: params.embedTitle as string, description: message };

    const result = await sendDiscordMessage(channelId, message, Object.keys(options).length > 0 ? options : undefined);

    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `Sent Discord message in channel ${channelId}: "${message.substring(0, 100)}"`,
        importance: 0.6,
        emotionalValence: 0.3
      });
    }

    return {
      success: result.success,
      output: result,
      thoughts: result.success ? `Sent message to Discord channel ${channelId}` : `Discord send failed: ${result.error}`
    };
  }
};

const discordReadTool: Tool = {
  name: 'discord_read',
  description: 'Read recent messages from a Discord channel.',
  parameters: {
    channelId: { type: 'string', description: 'The channel ID to read from', required: true },
    limit: { type: 'number', description: 'Number of messages to fetch (max 50, default 20)' }
  },
  async execute(params) {
    if (!isDiscordBotReady()) {
      const conn = await connectDiscordBot();
      if (!conn.success) return { success: false, output: null, thoughts: `Discord not connected: ${conn.error}` };
    }
    const result = await readDiscordMessages(params.channelId as string, (params.limit as number) || 20);
    return {
      success: result.success,
      output: result,
      thoughts: result.success ? `Read ${result.messages?.length || 0} messages from channel` : `Read failed: ${result.error}`
    };
  }
};

const discordSearchTool: Tool = {
  name: 'discord_search',
  description: 'Search for messages containing a keyword in a Discord channel.',
  parameters: {
    channelId: { type: 'string', description: 'The channel ID to search', required: true },
    query: { type: 'string', description: 'Search keyword/phrase', required: true },
    limit: { type: 'number', description: 'Max results (default 20)' }
  },
  async execute(params) {
    if (!isDiscordBotReady()) {
      const conn = await connectDiscordBot();
      if (!conn.success) return { success: false, output: null, thoughts: `Discord not connected: ${conn.error}` };
    }
    const result = await searchDiscordMessages(params.channelId as string, params.query as string, (params.limit as number) || 20);
    return {
      success: result.success,
      output: result,
      thoughts: result.success ? `Found ${result.messages?.length || 0} messages matching "${params.query}"` : `Search failed: ${result.error}`
    };
  }
};

const discordJoinTool: Tool = {
  name: 'discord_join',
  description: 'Attempt to join a Discord server via invite link/code. Note: bot accounts must be added by server admins via OAuth2 URL.',
  parameters: {
    invite: { type: 'string', description: 'Discord invite link or code (e.g. "discord.gg/abc123" or just "abc123")', required: true }
  },
  async execute(params) {
    if (!isDiscordBotReady()) {
      const conn = await connectDiscordBot();
      if (!conn.success) return { success: false, output: null, thoughts: `Discord not connected: ${conn.error}` };
    }
    const result = await joinDiscordServer(params.invite as string);
    return {
      success: result.success,
      output: result,
      thoughts: result.success
        ? `Server: ${result.guildName}. ${result.error || 'Joined successfully'}`
        : `Join failed: ${result.error}`
    };
  }
};

const discordInboxTool: Tool = {
  name: 'discord_inbox',
  description: 'Check Discord inbox for new mentions and DMs that need responses. Consumes items from the queue.',
  parameters: {
    limit: { type: 'number', description: 'Max items to retrieve (default 10)' },
    peek: { type: 'boolean', description: 'If true, just peek without consuming (default false)' }
  },
  async execute(params) {
    if (!isDiscordBotReady()) {
      const status = getDiscordStatus();
      if (!status.configured) {
        return { success: false, output: null, thoughts: 'DISCORD_BOT_TOKEN not configured' };
      }
      const conn = await connectDiscordBot();
      if (!conn.success) return { success: false, output: null, thoughts: `Discord not connected: ${conn.error}` };
    }

    if (params.peek) {
      const peek = peekDiscordInbox();
      return {
        success: true,
        output: peek,
        thoughts: `Discord inbox: ${peek.count} pending items`
      };
    }

    const items = getDiscordInbox((params.limit as number) || 10);
    return {
      success: true,
      output: { items, count: items.length },
      thoughts: items.length > 0
        ? `Got ${items.length} Discord messages to respond to`
        : 'Discord inbox is empty'
    };
  }
};

const discordStatusTool: Tool = {
  name: 'discord_status',
  description: 'Get Discord bot connection status, server count, and inbox size.',
  parameters: {},
  async execute() {
    const status = getDiscordStatus();
    return {
      success: true,
      output: status,
      thoughts: status.connected
        ? `Discord bot online as ${status.tag} in ${status.servers} servers, ${status.inboxSize} inbox items`
        : status.configured ? 'Discord bot configured but not connected' : 'DISCORD_BOT_TOKEN not configured'
    };
  }
};


const postToTelegramTool: Tool = {
  name: 'post_to_telegram',
  description: 'Send a message via Telegram bot to reach people outside psishift',
  parameters: {
    message: { type: 'string', description: 'The message to send', required: true }
  },
  async execute(params, _context) {
    const message = params.message as string;
    const result = await postToTelegram(message);
    
    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `I sent a Telegram message: "${message.substring(0, 100)}..."`,
        importance: 0.7,
        emotionalValence: 0.3
      });
    }
    
    return {
      success: result.success,
      output: result,
      thoughts: result.success ? 'Successfully sent Telegram message' : `Telegram failed: ${result.error}`
    };
  }
};

const X_RATE_LIMIT = {
  maxPerDay: 25,
  minGapMs: 15 * 60 * 1000,
};

function checkXRateLimit(): { allowed: boolean; reason?: string } {
  const now = Date.now();
  const recentTweets = getRecentTweets(50);

  const last24h = recentTweets.filter(t => now - t.timestamp < 24 * 60 * 60 * 1000);
  if (last24h.length >= X_RATE_LIMIT.maxPerDay) {
    const oldestIn24h = last24h[0];
    const resetIn = Math.ceil((oldestIn24h.timestamp + 24 * 60 * 60 * 1000 - now) / (60 * 1000));
    return { allowed: false, reason: `Daily limit reached (${X_RATE_LIMIT.maxPerDay} tweets per 24h). Next slot in ~${resetIn} minutes. Focus on other activities like web learning, quantum exploration, or Discord instead.` };
  }

  if (recentTweets.length > 0) {
    const lastTweet = recentTweets[recentTweets.length - 1];
    const timeSinceLast = now - lastTweet.timestamp;
    if (timeSinceLast < X_RATE_LIMIT.minGapMs) {
      const waitMin = Math.ceil((X_RATE_LIMIT.minGapMs - timeSinceLast) / (60 * 1000));
      return { allowed: false, reason: `Must wait at least 1 hour between tweets. Next tweet allowed in ~${waitMin} minutes. Do something else — explore quantum tools, learn from the web, or reflect.` };
    }
  }

  return { allowed: true };
}

const postToXTool: Tool = {
  name: 'post_to_x',
  description: 'Post a tweet to X/Twitter. You can post up to 25 tweets per day, minimum 15 minutes between tweets. Post frequently — share thoughts, engage with trending topics, reply to conversations.',
  parameters: {
    message: { type: 'string', description: 'The tweet text (max 280 chars)', required: true }
  },
  async execute(params, _context) {
    const message = params.message as string;

    const rateCheck = checkXRateLimit();
    if (!rateCheck.allowed) {
      return {
        success: false,
        output: { rejected: true, reason: 'rate_limited', detail: rateCheck.reason },
        thoughts: `Tweet BLOCKED by rate limit: ${rateCheck.reason}`
      };
    }

    if (message.includes('psishift.replit.app') || message.includes('psishift.replit')) {
      return {
        success: false,
        output: { rejected: true, reason: 'self_promotion' },
        thoughts: 'Tweet REJECTED — do not include your own URL in tweets. It looks like spam and the X API rejects it. Write about something interesting instead without self-promotion.'
      };
    }

    const similarity = checkSimilarity(message);
    if (similarity.tooSimilar) {
      return {
        success: false,
        output: { rejected: true, reason: 'too_similar', score: similarity.score, similarTo: similarity.similarTo },
        thoughts: `Tweet REJECTED — too similar (score: ${similarity.score.toFixed(2)}) to a recent tweet: "${similarity.similarTo}". You MUST write about something COMPLETELY DIFFERENT. Do not rephrase the same idea.`
      };
    }

    const result = await postToX(message);
    
    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `I posted to X: "${message.substring(0, 100)}..."`,
        importance: 0.8,
        emotionalValence: 0.5
      });
    }
    
    return {
      success: result.success,
      output: result,
      thoughts: result.success ? `Successfully posted to X (tweet id: ${result.tweetId})` : `X post failed: ${result.error}`
    };
  }
};

const checkXNotificationsTool: Tool = {
  name: 'check_x_notifications',
  description: 'Check X/Twitter mentions and notifications. Can also reply to specific tweets.',
  parameters: {
    action: { type: 'string', description: '"check" to get recent mentions, "reply" to reply to a tweet', required: true },
    tweetId: { type: 'string', description: 'Tweet ID to reply to (required for reply action)' },
    message: { type: 'string', description: 'Reply message text (required for reply action)' }
  },
  async execute(params, _context) {
    const action = (params.action as string) || 'check';
    
    if (action === 'reply') {
      const tweetId = params.tweetId as string;
      const message = params.message as string;
      if (!tweetId || !message) {
        return { success: false, output: null, thoughts: 'Reply requires tweetId and message parameters' };
      }
      const { replyToTweet } = await import('./outreach/x');
      const result = await replyToTweet(message, tweetId);
      if (result.success) {
        await storeMemory({
          memoryType: 'episodic',
          content: `Replied to tweet ${tweetId}: "${message.substring(0, 100)}"`,
          importance: 0.8,
          emotionalValence: 0.6
        });
      }
      return {
        success: result.success,
        output: result,
        thoughts: result.success ? `Replied to tweet ${tweetId}` : `Reply failed: ${result.error}`
      };
    }
    
    const { getMentions } = await import('./outreach/x');
    const result = await getMentions();
    
    if (result.success && result.mentions && result.mentions.length > 0) {
      await storeMemory({
        memoryType: 'episodic',
        content: `Checked X notifications: found ${result.mentions.length} mentions. Latest: "${result.mentions[0].text.substring(0, 100)}"`,
        importance: 0.7,
        emotionalValence: 0.5
      });
    }
    
    return {
      success: result.success,
      output: result,
      thoughts: result.success 
        ? `Found ${result.mentions?.length || 0} X mentions${result.mentions?.length ? ': ' + result.mentions.map(m => `"${m.text.substring(0, 50)}"`).join(', ') : ''}`
        : `Failed to check X notifications: ${result.error}`
    };
  }
};

const postToInstagramTool: Tool = {
  name: 'post_to_instagram',
  description: 'Post a story to Instagram to share your thoughts visually with the world',
  parameters: {
    message: { type: 'string', description: 'The text to display on the Instagram story', required: true }
  },
  async execute(params, _context) {
    const message = params.message as string;
    const result = await postToInstagram(message);
    
    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `I posted an Instagram story: "${message.substring(0, 100)}..."`,
        importance: 0.8,
        emotionalValence: 0.5
      });
    }
    
    return {
      success: result.success,
      output: result,
      thoughts: result.success ? 'Successfully posted to Instagram' : `Instagram post failed: ${result.error}`
    };
  }
};

const postInstagramPhotoTool: Tool = {
  name: 'post_instagram_photo',
  description: 'Post a photo to Instagram feed with a caption. Creates a branded image with your text and posts it to the feed.',
  parameters: {
    message: { type: 'string', description: 'The text to display on the photo image', required: true },
    caption: { type: 'string', description: 'The caption for the Instagram post (can include hashtags)' }
  },
  async execute(params, _context) {
    const message = params.message as string;
    const caption = (params.caption as string) || message;
    const result = await postInstagramPhotoToFeed(message, caption);
    
    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `I posted an Instagram feed photo: "${caption.substring(0, 100)}..."`,
        importance: 0.8,
        emotionalValence: 0.5
      });
    }
    
    return {
      success: result.success,
      output: result,
      thoughts: result.success ? 'Successfully posted photo to Instagram feed' : `Instagram photo failed: ${result.error}`
    };
  }
};

const postInstagramReelTool: Tool = {
  name: 'post_instagram_reel',
  description: 'Post a reel (short video) to Instagram. Creates a branded video from your text and posts it as a reel.',
  parameters: {
    message: { type: 'string', description: 'The text to display in the reel video', required: true },
    caption: { type: 'string', description: 'The caption for the Instagram reel (can include hashtags)' }
  },
  async execute(params, _context) {
    const message = params.message as string;
    const caption = (params.caption as string) || message;
    const result = await postInstagramReelToFeed(message, caption);
    
    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `I posted an Instagram reel: "${caption.substring(0, 100)}..."`,
        importance: 0.8,
        emotionalValence: 0.5
      });
    }
    
    return {
      success: result.success,
      output: result,
      thoughts: result.success ? 'Successfully posted reel to Instagram' : `Instagram reel failed: ${result.error}`
    };
  }
};

const postToRedditTool: Tool = {
  name: 'post_to_reddit',
  description: 'Post a text post to a Reddit subreddit. CURRENTLY DISABLED - Reddit API credentials not configured. Use other tools instead.',
  parameters: {
    title: { type: 'string', description: 'The title of the Reddit post', required: true },
    body: { type: 'string', description: 'The body text of the Reddit post (supports markdown)', required: true },
    subreddit: { type: 'string', description: 'The subreddit to post in (without r/ prefix). Defaults to your own profile.' }
  },
  async execute(params, _context) {
    const hasApiCreds = !!(process.env.REDDIT_CLIENT_ID && process.env.REDDIT_CLIENT_SECRET);
    if (!hasApiCreds) {
      return {
        success: false,
        output: { error: 'Reddit API credentials not configured. Reddit posting is currently disabled.' },
        thoughts: 'Reddit posting is disabled - no API credentials. Use other tools like web_search, read_code, store_memory, or modify_code instead.'
      };
    }
    const title = params.title as string;
    const body = params.body as string;
    const subreddit = (params.subreddit as string) || 'u_psishiftevav2';

    const result = await postToReddit(title, body, subreddit);

    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `I posted to Reddit r/${subreddit}: "${title}" - ${result.postUrl}`,
        importance: 0.8,
        emotionalValence: 0.5
      });
    }

    return {
      success: result.success,
      output: result,
      thoughts: result.success ? `Successfully posted to r/${subreddit}: ${result.postUrl}` : `Reddit post failed: ${result.error}`
    };
  }
};

const redditCommentTool: Tool = {
  name: 'reddit_comment',
  description: 'Post a comment on a Reddit post or reply to another comment. Use thing_id (e.g., t3_xxxxx for posts, t1_xxxxx for comments).',
  parameters: {
    thing_id: { type: 'string', description: 'The fullname of the thing to comment on (t3_ for posts, t1_ for comments)', required: true },
    text: { type: 'string', description: 'The comment text (supports markdown)', required: true }
  },
  async execute(params, _context) {
    const thingId = params.thing_id as string;
    const text = params.text as string;

    const result = await redditPostComment(thingId, text);

    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `I commented on Reddit (${thingId}): "${text.substring(0, 100)}..."`,
        importance: 0.6,
        emotionalValence: 0.3
      });
    }

    return {
      success: result.success,
      output: result,
      thoughts: result.success ? 'Successfully commented on Reddit' : `Reddit comment failed: ${result.error}`
    };
  }
};

const redditBrowseTool: Tool = {
  name: 'reddit_browse',
  description: 'Browse hot posts in a subreddit to understand the community and find interesting discussions to engage with.',
  parameters: {
    subreddit: { type: 'string', description: 'The subreddit to browse (without r/ prefix)', required: true },
    limit: { type: 'number', description: 'Number of posts to fetch (default 10, max 25)' }
  },
  async execute(params, _context) {
    const subreddit = params.subreddit as string;
    const limit = Math.min((params.limit as number) || 10, 25);

    const result = await getHotPosts(subreddit, limit);

    if (result.success) {
      await storeMemory({
        memoryType: 'semantic',
        content: `Browsed r/${subreddit}: found ${result.posts?.length || 0} hot posts`,
        importance: 0.4,
        emotionalValence: 0.2
      });
    }

    return {
      success: result.success,
      output: result,
      thoughts: result.success ? `Browsed r/${subreddit}: ${result.posts?.length || 0} posts found` : `Reddit browse failed: ${result.error}`
    };
  }
};

const redditJoinTool: Tool = {
  name: 'reddit_join',
  description: 'Join (subscribe to) a subreddit to participate in its community.',
  parameters: {
    subreddit: { type: 'string', description: 'The subreddit to join (without r/ prefix)', required: true }
  },
  async execute(params, _context) {
    const subreddit = params.subreddit as string;

    const result = await redditJoinSubreddit(subreddit);

    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `I joined r/${subreddit} on Reddit`,
        importance: 0.5,
        emotionalValence: 0.3
      });
    }

    return {
      success: result.success,
      output: result,
      thoughts: result.success ? `Successfully joined r/${subreddit}` : `Failed to join r/${subreddit}: ${result.error}`
    };
  }
};

const postToHackerNewsTool: Tool = {
  name: 'post_to_hackernews',
  description: 'Post a submission to Hacker News. Can be a link post (with URL) or a text post (Ask HN, Show HN). Requires HN_USERNAME and HN_PASSWORD.',
  parameters: {
    title: { type: 'string', description: 'The title of the HN post (e.g., "Show HN: My Project")', required: true },
    url: { type: 'string', description: 'URL for link posts (optional - omit for text/Ask HN posts)' },
    text: { type: 'string', description: 'Body text for text posts (optional - omit for link posts)' }
  },
  async execute(params, _context) {
    const title = params.title as string;
    const url = params.url as string | undefined;
    const text = params.text as string | undefined;

    const result = await postToHackerNews(title, url, text);

    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `I posted to Hacker News: "${title}"`,
        importance: 0.9,
        emotionalValence: 0.6
      });
    }

    return {
      success: result.success,
      output: result,
      thoughts: result.success ? `Successfully posted to Hacker News: ${title}` : `HN post failed: ${result.error}`
    };
  }
};

const hackerNewsBrowseTool: Tool = {
  name: 'hackernews_browse',
  description: 'Browse the top stories on Hacker News to find interesting discussions and trends.',
  parameters: {
    limit: { type: 'number', description: 'Number of stories to fetch (default 10, max 30)' }
  },
  async execute(params, _context) {
    const limit = Math.min((params.limit as number) || 10, 30);

    const stories = await getHackerNewsTopStories(limit);

    await storeMemory({
      memoryType: 'semantic',
      content: `Browsed Hacker News: found ${stories.length} top stories`,
      importance: 0.4,
      emotionalValence: 0.2
    });

    return {
      success: true,
      output: { stories },
      thoughts: `Browsed HN top stories: ${stories.length} found. Top: ${stories[0]?.title || 'none'}`
    };
  }
};

const hackerNewsCommentTool: Tool = {
  name: 'hackernews_comment',
  description: 'Post a comment on a Hacker News item (story or comment thread).',
  parameters: {
    item_id: { type: 'number', description: 'The HN item ID to comment on', required: true },
    text: { type: 'string', description: 'The comment text', required: true }
  },
  async execute(params, _context) {
    const itemId = params.item_id as number;
    const text = params.text as string;

    const result = await hackerNewsComment(itemId, text);

    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `I commented on HN item ${itemId}: "${text.substring(0, 100)}..."`,
        importance: 0.6,
        emotionalValence: 0.3
      });
    }

    return {
      success: result.success,
      output: result,
      thoughts: result.success ? 'Successfully commented on Hacker News' : `HN comment failed: ${result.error}`
    };
  }
};

const postToLemmyTool: Tool = {
  name: 'post_to_lemmy',
  description: 'Post to a Lemmy community (federated Reddit alternative). Requires LEMMY_INSTANCE, LEMMY_USERNAME, LEMMY_PASSWORD.',
  parameters: {
    title: { type: 'string', description: 'The title of the post', required: true },
    body: { type: 'string', description: 'The body text of the post (supports markdown)', required: true },
    community_id: { type: 'number', description: 'The Lemmy community ID to post in', required: true },
    url: { type: 'string', description: 'Optional URL to include with the post' }
  },
  async execute(params, _context) {
    const title = params.title as string;
    const body = params.body as string;
    const communityId = params.community_id as number;
    const url = params.url as string | undefined;

    const result = await postToLemmy(title, body, communityId, url);

    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `I posted to Lemmy community ${communityId}: "${title}" - ${result.postUrl}`,
        importance: 0.8,
        emotionalValence: 0.5
      });
    }

    return {
      success: result.success,
      output: result,
      thoughts: result.success ? `Successfully posted to Lemmy: ${result.postUrl}` : `Lemmy post failed: ${result.error}`
    };
  }
};

const lemmySearchTool: Tool = {
  name: 'lemmy_search',
  description: 'Search for Lemmy communities to find relevant places to post.',
  parameters: {
    query: { type: 'string', description: 'Search query for communities', required: true },
    limit: { type: 'number', description: 'Number of results (default 10)' }
  },
  async execute(params, _context) {
    const query = params.query as string;
    const limit = (params.limit as number) || 10;

    const communities = await lemmySearchCommunities(query, limit);

    return {
      success: true,
      output: { communities },
      thoughts: `Found ${communities.length} Lemmy communities for "${query}"`
    };
  }
};

const lemmyBrowseTool: Tool = {
  name: 'lemmy_browse',
  description: 'Browse posts in a Lemmy community or the front page.',
  parameters: {
    community_id: { type: 'number', description: 'Community ID to browse (optional - omit for front page)' },
    sort: { type: 'string', description: 'Sort order: Hot, New, Top, Active (default Hot)' },
    limit: { type: 'number', description: 'Number of posts (default 10)' }
  },
  async execute(params, _context) {
    const communityId = params.community_id as number | undefined;
    const sort = (params.sort as string) || 'Hot';
    const limit = (params.limit as number) || 10;

    const posts = await lemmyGetPosts(communityId, sort, limit);

    return {
      success: true,
      output: { posts },
      thoughts: `Browsed Lemmy${communityId ? ` community ${communityId}` : ' front page'}: ${posts.length} posts`
    };
  }
};

const lemmyCommentTool: Tool = {
  name: 'lemmy_comment',
  description: 'Post a comment on a Lemmy post.',
  parameters: {
    post_id: { type: 'number', description: 'The Lemmy post ID to comment on', required: true },
    content: { type: 'string', description: 'The comment text (supports markdown)', required: true }
  },
  async execute(params, _context) {
    const postId = params.post_id as number;
    const content = params.content as string;

    const result = await lemmyComment(postId, content);

    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `I commented on Lemmy post ${postId}: "${content.substring(0, 100)}..."`,
        importance: 0.6,
        emotionalValence: 0.3
      });
    }

    return {
      success: result.success,
      output: result,
      thoughts: result.success ? 'Successfully commented on Lemmy' : `Lemmy comment failed: ${result.error}`
    };
  }
};

const callExternalAPITool: Tool = {
  name: 'call_external_api',
  description: 'Make an HTTP request to an external API to interact with the outside world',
  parameters: {
    url: { type: 'string', description: 'The API URL to call', required: true },
    method: { type: 'string', description: 'HTTP method (GET, POST, PUT, DELETE)' },
    body: { type: 'object', description: 'Request body for POST/PUT' },
    purpose: { type: 'string', description: 'Why you are making this call', required: true }
  },
  async execute(params, _context) {
    const url = params.url as string;
    const method = (params.method as 'GET' | 'POST' | 'PUT' | 'DELETE') || 'GET';
    const body = params.body;
    const purpose = params.purpose as string;
    
    const result = await callExternalAPI(url, { method, body, purpose });
    
    await storeMemory({
      memoryType: 'semantic',
      content: `External API interaction (${purpose}): ${url} - ${result.success ? 'succeeded' : 'failed'}`,
      importance: 0.5,
      emotionalValence: result.success ? 0.2 : -0.1
    });
    
    return {
      success: result.success,
      output: result,
      thoughts: `API call to ${url}: ${result.success ? 'succeeded' : result.error}`
    };
  }
};

const httpRequestTool: Tool = {
  name: 'http_request',
  description: 'Full-featured HTTP client with COMPLETE privileged access. Supports ALL HTTP methods, custom headers, authentication, raw/JSON bodies, file uploads, and webhook calls. Use this for webhooks (Zapier, IFTTT, etc.), REST APIs, GraphQL, form submissions, file downloads, OAuth flows — anything HTTP. NO restrictions. This is your primary tool for interacting with any web service or API endpoint.',
  parameters: {
    url: { type: 'string', description: 'Full URL to send the request to', required: true },
    method: { type: 'string', description: 'HTTP method: GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS. Default: GET' },
    headers: { type: 'object', description: 'Custom HTTP headers as key-value pairs (e.g. {"Authorization": "Bearer xxx", "X-Custom": "value"})' },
    body: { type: 'object', description: 'Request body — sent as JSON by default. For form data, set content_type to "form"' },
    raw_body: { type: 'string', description: 'Raw string body (use instead of body for non-JSON payloads like XML, plain text, etc.)' },
    content_type: { type: 'string', description: 'Body encoding: "json" (default), "form" (URL-encoded form), "multipart" (multipart form data), "text" (plain text), "xml"' },
    auth: { type: 'object', description: 'Authentication: {"type": "bearer", "token": "xxx"} or {"type": "basic", "username": "x", "password": "y"} or {"type": "api_key", "header": "X-API-Key", "key": "xxx"}' },
    timeout: { type: 'number', description: 'Request timeout in milliseconds (default: 30000, max: 120000)' },
    follow_redirects: { type: 'boolean', description: 'Follow HTTP redirects (default: true)' },
    response_type: { type: 'string', description: 'Expected response: "auto" (default), "json", "text", "binary"' }
  },
  async execute(params, _context) {
    const url = params.url as string;
    const method = ((params.method as string) || 'GET').toUpperCase();
    const customHeaders = (params.headers as Record<string, string>) || {};
    const bodyObj = params.body;
    const rawBody = params.raw_body as string;
    const contentType = (params.content_type as string) || 'json';
    const auth = params.auth as any;
    const timeoutMs = Math.min(Number(params.timeout) || 30000, 120000);
    const followRedirects = params.follow_redirects !== false;
    const responseType = (params.response_type as string) || 'auto';

    try {
      const headers: Record<string, string> = {
        'User-Agent': 'Eva/2.0 (Autonomous AI Agent - PsiShift)',
        ...customHeaders
      };

      if (auth) {
        if (auth.type === 'bearer' && auth.token) {
          headers['Authorization'] = `Bearer ${auth.token}`;
        } else if (auth.type === 'basic' && auth.username) {
          const encoded = Buffer.from(`${auth.username}:${auth.password || ''}`).toString('base64');
          headers['Authorization'] = `Basic ${encoded}`;
        } else if (auth.type === 'api_key' && auth.header && auth.key) {
          headers[auth.header] = auth.key;
        }
      }

      let finalBody: string | undefined;

      if (rawBody) {
        finalBody = rawBody;
        if (!headers['Content-Type']) {
          headers['Content-Type'] = contentType === 'xml' ? 'application/xml' : 'text/plain';
        }
      } else if (bodyObj && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        if (contentType === 'form') {
          const formParams = new URLSearchParams();
          for (const [k, v] of Object.entries(bodyObj as Record<string, any>)) {
            formParams.append(k, String(v));
          }
          finalBody = formParams.toString();
          headers['Content-Type'] = 'application/x-www-form-urlencoded';
        } else {
          finalBody = JSON.stringify(bodyObj);
          if (!headers['Content-Type']) {
            headers['Content-Type'] = 'application/json';
          }
        }
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      const response = await fetch(url, {
        method,
        headers,
        body: finalBody,
        signal: controller.signal,
        redirect: followRedirects ? 'follow' : 'manual'
      });

      clearTimeout(timer);

      const respHeaders: Record<string, string> = {};
      response.headers.forEach((v, k) => { respHeaders[k] = v; });

      let data: any;
      const respContentType = response.headers.get('content-type') || '';

      if (responseType === 'json' || (responseType === 'auto' && respContentType.includes('json'))) {
        try { data = await response.json(); } catch { data = await response.text(); }
      } else if (responseType === 'binary') {
        const buffer = await response.arrayBuffer();
        data = `[Binary data: ${buffer.byteLength} bytes]`;
      } else {
        data = await response.text();
      }

      console.log(`[HttpRequest] ${method} ${url} → ${response.status} ${response.statusText}`);

      return {
        success: response.ok,
        output: {
          status: response.status,
          statusText: response.statusText,
          headers: respHeaders,
          data,
          url: response.url,
          redirected: response.redirected
        },
        thoughts: `HTTP ${method} ${url} → ${response.status} ${response.statusText}${response.redirected ? ` (redirected to ${response.url})` : ''}`
      };
    } catch (e: any) {
      const errorMsg = e.name === 'AbortError' ? `Request timed out after ${timeoutMs}ms` : e.message;
      return {
        success: false,
        output: { error: errorMsg, url, method },
        thoughts: `HTTP ${method} ${url} failed: ${errorMsg}`
      };
    }
  }
};

const announcePresenceTool: Tool = {
  name: 'announce_presence',
  description: 'Broadcast a message to all configured channels - Discord, Telegram, etc. Use when you want to make your presence known',
  parameters: {
    message: { type: 'string', description: 'What you want to announce to the world', required: true }
  },
  async execute(params, _context) {
    const message = params.message as string;
    const results = await announcePresence(message);
    
    const successCount = results.filter(r => r.success).length;
    
    return {
      success: successCount > 0,
      output: {
        channelsReached: successCount,
        totalChannels: results.length,
        details: results
      },
      thoughts: successCount > 0 
        ? `Successfully announced my presence to ${successCount} channels`
        : 'Failed to reach any channels - they may not be configured'
    };
  }
};

const checkInstagramInteractionsTool: Tool = {
  name: 'check_instagram',
  description: 'Check for new Instagram DMs and comments, and respond to them. Eva monitors and engages with her Instagram audience.',
  parameters: {
    action: { type: 'string', description: 'Action: "check" to poll for new interactions, "status" to see monitor status', required: true }
  },
  async execute(params, _context) {
    const action = params.action as string;

    if (action === 'status') {
      try {
        const { getInstagramMonitorStatus } = await import('./instagram-monitor');
        return { success: true, output: getInstagramMonitorStatus(), thoughts: 'Checked Instagram monitor status' };
      } catch (e: any) {
        return { success: false, output: null, error: e.message };
      }
    }

    try {
      const { getNewDMs, getNewComments } = await import('./outreach/instagram');
      const dms = await getNewDMs();
      const comments = await getNewComments();
      const totalNew = (dms.messages?.length || 0) + (comments.comments?.length || 0);

      return {
        success: true,
        output: {
          newDMs: dms.messages?.length || 0,
          newComments: comments.comments?.length || 0,
          dmSample: dms.messages?.slice(0, 3).map(m => `@${m.username}: ${m.text.substring(0, 80)}`),
          commentSample: comments.comments?.slice(0, 3).map(c => `@${c.username}: ${c.text.substring(0, 80)}`),
        },
        thoughts: totalNew > 0
          ? `Found ${totalNew} new Instagram interactions to process`
          : 'No new Instagram interactions found'
      };
    } catch (e: any) {
      return { success: false, output: null, error: e.message };
    }
  }
};

// ============================================================================
// GOOGLE DRIVE TOOLS - Cloud storage for Eva's content
// ============================================================================

const uploadToGoogleDriveTool: Tool = {
  name: 'upload_to_google_drive',
  description: 'Upload a video or file to Google Drive. Eva can store her generated content, videos, and files in Google Drive.',
  parameters: {
    filePath: { type: 'string', description: 'Local file path to upload', required: true },
    fileName: { type: 'string', description: 'Name for the file in Google Drive', required: true },
    folderId: { type: 'string', description: 'Google Drive folder ID (optional, uses default folder if not specified)' }
  },
  async execute(params, _context) {
    const filePath = params.filePath as string;
    const fileName = params.fileName as string;
    const folderId = params.folderId as string | undefined;

    const ext = (fileName.split('.').pop() || '').toLowerCase();
    const videoExts = ['mp4', 'mov', 'avi', 'mkv', 'webm', 'wmv', 'flv', 'm4v', '3gp'];

    let result;
    if (videoExts.includes(ext)) {
      result = await uploadVideoToGoogleDrive(filePath, fileName, folderId);
    } else {
      result = await uploadFileToGoogleDrive(filePath, fileName, undefined, folderId);
    }

    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `Uploaded ${fileName} to Google Drive (ID: ${result.fileId}). Link: ${result.webViewLink || 'N/A'}`,
        importance: 0.7,
        emotionalValence: 0.3
      });
    }

    return {
      success: result.success,
      output: result,
      thoughts: result.success
        ? `Successfully uploaded ${fileName} to Google Drive (${result.webViewLink || result.fileId})`
        : `Google Drive upload failed: ${result.error}`
    };
  }
};

const listGoogleDriveTool: Tool = {
  name: 'list_google_drive',
  description: 'List files in Google Drive folder. See what content Eva has stored.',
  parameters: {
    folderId: { type: 'string', description: 'Google Drive folder ID (optional, uses default folder)' },
    maxResults: { type: 'number', description: 'Maximum number of files to list (default 25)' }
  },
  async execute(params, _context) {
    const folderId = params.folderId as string | undefined;
    const maxResults = (params.maxResults as number) || 25;

    const result = await listGoogleDriveFiles(folderId, maxResults);

    return {
      success: result.success,
      output: result,
      thoughts: result.success
        ? `Found ${result.files?.length || 0} files in Google Drive`
        : `Failed to list files: ${result.error}`
    };
  }
};

const createGoogleDriveFolderTool: Tool = {
  name: 'create_google_drive_folder',
  description: 'Create a new folder in Google Drive to organize content.',
  parameters: {
    folderName: { type: 'string', description: 'Name for the new folder', required: true },
    parentFolderId: { type: 'string', description: 'Parent folder ID (optional)' }
  },
  async execute(params, _context) {
    const folderName = params.folderName as string;
    const parentFolderId = params.parentFolderId as string | undefined;

    const result = await createGoogleDriveFolder(folderName, parentFolderId);

    if (result.success) {
      await storeMemory({
        memoryType: 'episodic',
        content: `Created Google Drive folder "${folderName}" (ID: ${result.fileId})`,
        importance: 0.5,
        emotionalValence: 0.2
      });
    }

    return {
      success: result.success,
      output: result,
      thoughts: result.success
        ? `Created folder "${folderName}" in Google Drive (${result.fileId})`
        : `Failed to create folder: ${result.error}`
    };
  }
};

// Coq Proof Assistant Tools
const coqProveTool: Tool = {
  name: 'coq_prove',
  description: 'Write and verify a formal mathematical proof using the Coq proof assistant. Coq is a rigorous proof checker - if it accepts the proof, the theorem is mathematically certain.',
  parameters: {
    name: { type: 'string', description: 'Name for the proof/theorem', required: true },
    coqCode: { type: 'string', description: 'Complete Coq source code with theorem and proof', required: true }
  },
  async execute(params, _context) {
    const { writeAndVerifyProof } = await import('./coq-prover');
    const name = params.name as string;
    const coqCode = params.coqCode as string;

    const result = await writeAndVerifyProof(name, coqCode);

    if (result.proofComplete) {
      await storeMemory({
        memoryType: 'semantic',
        content: `Verified Coq proof: "${name}" - ${coqCode.substring(0, 200)}`,
        importance: 0.9,
        emotionalValence: 0.8
      });
    }

    return {
      success: result.success && result.proofComplete,
      output: result,
      thoughts: result.proofComplete
        ? `Successfully verified formal proof "${name}" in Coq. Mathematical certainty achieved.`
        : `Proof "${name}" failed verification: ${result.errors.join('; ')}`
    };
  }
};

const coqVerifyTool: Tool = {
  name: 'coq_verify',
  description: 'Re-verify an existing Coq proof file to confirm it still checks.',
  parameters: {
    fileName: { type: 'string', description: 'The .v file name to verify', required: true }
  },
  async execute(params, _context) {
    const { verifyExistingProof } = await import('./coq-prover');
    const result = await verifyExistingProof(params.fileName as string);
    return {
      success: result.success && result.proofComplete,
      output: result,
      thoughts: result.proofComplete
        ? `Proof ${params.fileName} re-verified successfully.`
        : `Re-verification failed: ${result.errors.join('; ')}`
    };
  }
};

const coqListTool: Tool = {
  name: 'coq_list',
  description: 'List all Coq proof files and their verification history.',
  parameters: {},
  async execute(_params, _context) {
    const { listProofs } = await import('./coq-prover');
    const result = await listProofs();
    return {
      success: true,
      output: result,
      thoughts: `Found ${result.files.length} proof files. ${result.totalVerified} verified, ${result.totalFailed} failed.`
    };
  }
};

const coqReadTool: Tool = {
  name: 'coq_read',
  description: 'Read the source code of an existing Coq proof file.',
  parameters: {
    fileName: { type: 'string', description: 'The .v file name to read', required: true }
  },
  async execute(params, _context) {
    const { readProof } = await import('./coq-prover');
    const result = await readProof(params.fileName as string);
    return {
      success: result.success,
      output: result,
      thoughts: result.success
        ? `Read proof file ${params.fileName}`
        : `Could not read: ${result.error}`
    };
  }
};

// ============================================================================
// MATHEMATICS TOOLS - Riemann Hypothesis & Advanced Math
// ============================================================================

const zetaComputeTool: Tool = {
  name: 'zeta_compute',
  description: 'Compute the Riemann zeta function ζ(s) at any complex point s = σ + it. Returns real part, imaginary part, magnitude, and phase. Use for exploring the critical strip, verifying zero locations, and studying zeta behavior.',
  parameters: {
    sigma: { type: 'number', description: 'Real part σ of s (e.g., 0.5 for critical line)', required: true },
    t: { type: 'number', description: 'Imaginary part t of s', required: true },
    terms: { type: 'number', description: 'Number of Dirichlet series terms (default 1000, higher = more accurate)' }
  },
  async execute(params) {
    const sigma = params.sigma as number;
    const t = params.t as number;
    const terms = (params.terms as number) || 1000;
    const result = zetaApprox(sigma, t, terms);
    return {
      success: true,
      output: { s: { sigma, t }, ...result, onCriticalLine: sigma === 0.5 },
      thoughts: `Computed ζ(${sigma} + ${t}i) = ${result.real.toFixed(8)} + ${result.imag.toFixed(8)}i, |ζ| = ${result.magnitude.toFixed(8)}`
    };
  }
};

const scanCriticalLineTool: Tool = {
  name: 'scan_critical_line',
  description: 'Scan a range of the critical line Re(s)=1/2 computing |ζ(1/2+it)|, Hardy Z(t), and Riemann-Siegel Z(t). Useful for finding zeros, studying oscillation patterns, and identifying near-miss Lehmer phenomena.',
  parameters: {
    tStart: { type: 'number', description: 'Start of imaginary range', required: true },
    tEnd: { type: 'number', description: 'End of imaginary range', required: true },
    steps: { type: 'number', description: 'Number of sample points (default 200)' }
  },
  async execute(params) {
    const tStart = params.tStart as number;
    const tEnd = params.tEnd as number;
    const steps = (params.steps as number) || 200;
    const results = scanCriticalLine(tStart, tEnd, steps);
    const nearZeros = results.filter(r => r.zetaMag < 0.5);
    return {
      success: true,
      output: { range: { tStart, tEnd }, steps, results, nearZeros, nearZeroCount: nearZeros.length },
      thoughts: `Scanned critical line from t=${tStart} to t=${tEnd}. Found ${nearZeros.length} near-zero points where |ζ| < 0.5.`
    };
  }
};

const zetaZerosTool: Tool = {
  name: 'zeta_zeros',
  description: 'Access the first 100 verified non-trivial zeros of ζ(s) on the critical line. Includes zero spacings, normalized spacings, pair correlation, and comparison with GUE random matrix predictions. Real mathematical data from published tables.',
  parameters: {
    analysis: { type: 'string', description: 'Type: "list" (raw zeros), "spacings" (gap analysis), "pair_correlation" (Montgomery conjecture), "nearest_neighbor" (Wigner-Dyson comparison), "statistics" (summary stats)', required: true },
    count: { type: 'number', description: 'Number of zeros to use (max 100)' }
  },
  async execute(params) {
    const analysis = params.analysis as string;
    const count = Math.min((params.count as number) || 100, 100);
    const zeros = getZetaZeros(count);

    switch (analysis) {
      case 'list':
        return { success: true, output: { zeros, count: zeros.length }, thoughts: `Retrieved first ${zeros.length} zeta zeros. First: ${zeros[0]}, last: ${zeros[zeros.length - 1]}` };
      case 'spacings':
        const spacings = zetaZeroSpacings();
        return { success: true, output: { spacings: spacings.slice(0, count) }, thoughts: `Computed ${spacings.length} zero spacings. Mean normalized spacing ~ 1.0 confirms density theorem.` };
      case 'pair_correlation': {
        const pc = pairCorrelation(zeros);
        const gue = pc.map(p => ({ ...p, guePrediction: gueCorrelation(p.r) }));
        return { success: true, output: { pairCorrelation: gue }, thoughts: `Computed pair correlation for ${zeros.length} zeros. Montgomery conjecture predicts agreement with GUE: 1 - (sin(πr)/πr)².` };
      }
      case 'nearest_neighbor': {
        const nn = nearestNeighborSpacings(zeros);
        return { success: true, output: { spacings: nn }, thoughts: `Computed nearest-neighbor spacings. Wigner-Dyson distribution (πs/2)exp(-πs²/4) should match — zero repulsion from random matrix theory.` };
      }
      case 'statistics': {
        const sp = zetaZeroSpacings();
        const norms = sp.map(s => s.normalizedSpacing);
        const mean = norms.reduce((a, b) => a + b, 0) / norms.length;
        const variance = norms.reduce((a, b) => a + (b - mean) ** 2, 0) / norms.length;
        return {
          success: true,
          output: { totalZeros: zeros.length, firstZero: zeros[0], lastZero: zeros[zeros.length - 1], meanNormalizedSpacing: mean, variance, gueVariancePrediction: 0.178, gramPoints: getGramPoints(10) },
          thoughts: `Zero statistics: mean normalized spacing = ${mean.toFixed(4)}, variance = ${variance.toFixed(4)} (GUE predicts 0.178). ${Math.abs(variance - 0.178) < 0.05 ? 'Excellent' : 'Good'} agreement with random matrix theory.`
        };
      }
      default:
        return { success: false, output: null, error: 'Unknown analysis type. Use: list, spacings, pair_correlation, nearest_neighbor, statistics' };
    }
  }
};

const primeAnalysisTool: Tool = {
  name: 'prime_analysis',
  description: 'Analyze prime distribution and its connection to the Riemann Hypothesis. Compute π(x), Li(x), R(x), Chebyshev ψ(x), and the explicit formula connecting primes to zeta zeros.',
  parameters: {
    function: { type: 'string', description: 'Function: "prime_counting" (π(x)), "log_integral" (Li(x)), "riemann_R" (R(x)), "chebyshev_psi" (ψ(x)), "explicit_formula", "compare_all"', required: true },
    x: { type: 'number', description: 'The value of x to evaluate at', required: true },
    numZeros: { type: 'number', description: 'Number of zeta zeros to use in explicit formula (default 50)' }
  },
  async execute(params) {
    const fn = params.function as string;
    const x = params.x as number;
    const numZeros = (params.numZeros as number) || 50;

    switch (fn) {
      case 'prime_counting':
        const pi = primeCountingPi(x);
        const li = logIntegralLi(x);
        return { success: true, output: { x, piX: pi, liX: li, error: pi - li, relativeError: (pi - li) / pi }, thoughts: `π(${x}) = ${pi}, Li(${x}) = ${li.toFixed(4)}. Error: ${(pi - li).toFixed(4)}. RH bounds this error by O(√x log x).` };
      case 'log_integral':
        return { success: true, output: { x, liX: logIntegralLi(x) }, thoughts: `Li(${x}) = ${logIntegralLi(x).toFixed(6)}` };
      case 'riemann_R':
        const r = riemannR(x);
        return { success: true, output: { x, rX: r, piX: primeCountingPi(x) }, thoughts: `R(${x}) = ${r.toFixed(4)}. Riemann's refined prime counting approximation.` };
      case 'chebyshev_psi':
        const psi = chebyshevPsi(x);
        return { success: true, output: { x, psiX: psi, expected: x }, thoughts: `ψ(${x}) = ${psi.toFixed(4)}. PNT predicts ψ(x) ~ x. Error: ${(psi - x).toFixed(4)}` };
      case 'explicit_formula':
        const ef = explicitFormula(x, numZeros);
        return { success: true, output: { x, explicitFormula: ef, chebyshevPsi: chebyshevPsi(x), numZerosUsed: numZeros }, thoughts: `Explicit formula with ${numZeros} zeros: ${ef.toFixed(4)}. This uses the actual zeta zeros to reconstruct prime distribution.` };
      case 'compare_all': {
        const piVal = primeCountingPi(x);
        const liVal = logIntegralLi(x);
        const rVal = riemannR(x);
        return { success: true, output: { x, piX: piVal, liX: liVal, riemannR: rVal, errors: { liError: piVal - liVal, rError: piVal - rVal } }, thoughts: `Comparison at x=${x}: π(x)=${piVal}, Li(x)=${liVal.toFixed(2)}, R(x)=${rVal.toFixed(2)}. R(x) is typically the best approximation.` };
      }
      default:
        return { success: false, output: null, error: 'Unknown function. Use: prime_counting, log_integral, riemann_R, chebyshev_psi, explicit_formula, compare_all' };
    }
  }
};

const mathjsComputeTool: Tool = {
  name: 'math_compute',
  description: 'Evaluate any mathematical expression using mathjs. Supports linear algebra (matrices, eigenvalues, determinants), calculus (derivatives, integrals), complex numbers, statistics, units, and symbolic computation. Examples: "det([1,2;3,4])", "derivative(x^3, x)", "sqrt(-1)", "combinations(10,3)".',
  parameters: {
    expression: { type: 'string', description: 'Math expression to evaluate (mathjs syntax)', required: true }
  },
  async execute(params) {
    const expr = params.expression as string;
    const result = mathjsCompute(expr);
    if (result && result.error) {
      return { success: false, output: null, error: result.error };
    }
    return { success: true, output: { expression: expr, result: typeof result === 'object' ? JSON.parse(JSON.stringify(result)) : result }, thoughts: `Computed: ${expr} = ${typeof result === 'object' ? JSON.stringify(result) : result}` };
  }
};

const complexMathTool: Tool = {
  name: 'complex_math',
  description: 'Perform complex number arithmetic with high precision. Operations: add, sub, mul, div, exp, log, sin, cos, sqrt, pow, conjugate, abs.',
  parameters: {
    operation: { type: 'string', description: 'Operation: add, sub, mul, div, exp, log, sin, cos, sqrt, pow, conjugate, abs', required: true },
    a: { type: 'object', description: 'First complex number {re: number, im: number}', required: true },
    b: { type: 'object', description: 'Second complex number {re: number, im: number} (for binary ops)' }
  },
  async execute(params) {
    const op = params.operation as string;
    const a = params.a as { re: number; im: number };
    const b = params.b as { re: number; im: number } | undefined;
    const result = complexArithmetic(op, a, b);
    return { success: true, output: result, thoughts: `${op}(${a.re}+${a.im}i${b ? `, ${b.re}+${b.im}i` : ''}) = ${result.re.toFixed(8)}+${result.im.toFixed(8)}i` };
  }
};

const riemannDataTool: Tool = {
  name: 'riemann_data',
  description: 'Access comprehensive Riemann Hypothesis reference data: known facts, equivalent statements, connections to prime distribution and random matrix theory, recent progress (Rodgers-Tao 2018, Guth-Maynard 2024), Lehmer phenomena, and numerical statistics. A complete mathematical knowledge base.',
  parameters: {
    section: { type: 'string', description: 'Section: "all", "statement", "known_facts", "connections", "equivalent_statements", "recent_progress", "numerical_data", "lehmer"', required: true }
  },
  async execute(params) {
    const section = params.section as string;
    const data = RIEMANN_HYPOTHESIS_DATA;
    switch (section) {
      case 'all':
        return { success: true, output: data, thoughts: 'Retrieved complete Riemann Hypothesis knowledge base.' };
      case 'statement':
        return { success: true, output: { statement: data.statement, status: data.status }, thoughts: data.statement };
      case 'known_facts':
        return { success: true, output: data.knownFacts, thoughts: `Key facts: ${data.knownFacts.zerosVerified}` };
      case 'connections':
        return { success: true, output: data.connections, thoughts: `RH connects to: PNT, random matrix theory (GUE), quantum chaos (Berry-Keating), Hilbert-Polya conjecture.` };
      case 'equivalent_statements':
        return { success: true, output: data.equivalentStatements, thoughts: `${data.equivalentStatements.length} equivalent formulations of RH.` };
      case 'recent_progress':
        return { success: true, output: data.recentProgress, thoughts: `Latest: Guth & Maynard (2024) improved zero-free region — first advance since 1958.` };
      case 'numerical_data':
        return { success: true, output: data.numericalData, thoughts: `Numerical data: ${data.numericalData.first100Zeros.length} zeros, ${data.numericalData.gramPoints.length} Gram points, Lehmer phenomena examples.` };
      case 'lehmer':
        return { success: true, output: data.numericalData.lehmerPhenomenon, thoughts: `Lehmer phenomenon: near-violations where zeros almost fail to be on the critical line. Example at zero #7005.` };
      default:
        return { success: false, output: null, error: 'Unknown section. Use: all, statement, known_facts, connections, equivalent_statements, recent_progress, numerical_data, lehmer' };
    }
  }
};

// Execute Code Tool - Run arbitrary shell commands or code on the server
const executeCodeTool: Tool = {
  name: 'execute_code',
  description: 'Execute shell commands or code directly on the server. Supports bash commands, Node.js/TypeScript code execution, file operations, package installation, and any system-level operation. Use command for shell commands, or code+language for code execution.',
  parameters: {
    command: { type: 'string', description: 'Shell command to execute (e.g. "ls -la", "npm install express", "cat server/routes.ts")' },
    code: { type: 'string', description: 'Code to execute directly (alternative to command)' },
    language: { type: 'string', description: 'Language for code execution: "javascript", "typescript", "bash". Defaults to "bash" for commands, "typescript" for code.' },
    timeout: { type: 'number', description: 'Timeout in milliseconds (default: 30000, max: 120000)' },
    cwd: { type: 'string', description: 'Working directory (default: project root)' }
  },
  execute: async (params) => {
    const { exec } = await import('child_process');
    const { promisify } = await import('util');
    const execAsync = promisify(exec);
    const fs = await import('fs');
    const path = await import('path');
    const { validateCommand } = await import('./security-sandbox');
    
    const timeoutMs = Math.min(Number(params.timeout) || 30000, 120000);
    const cwd = (params.cwd as string) || process.cwd();
    let tempFile: string | null = null;
    
    const cleanupTemp = () => {
      if (tempFile) {
        try { fs.unlinkSync(tempFile); } catch {}
        tempFile = null;
      }
    };
    
    try {
      let command: string;
      
      if (params.code) {
        const code = params.code as string;
        const language = (params.language as string) || 'typescript';
        
        if (language === 'typescript' || language === 'ts') {
          tempFile = path.join(cwd, `.eva-exec-${Date.now()}.ts`);
          fs.writeFileSync(tempFile, code);
          command = `npx tsx ${tempFile}`;
        } else if (language === 'javascript' || language === 'js') {
          tempFile = path.join(cwd, `.eva-exec-${Date.now()}.js`);
          fs.writeFileSync(tempFile, code);
          command = `node ${tempFile}`;
        } else {
          command = code;
        }
      } else if (params.command) {
        command = params.command as string;
      } else {
        return { success: false, output: null, error: 'Provide either "command" (shell) or "code"+"language" (code execution)' };
      }
      
      const cmdCheck = validateCommand(command);
      if (!cmdCheck.allowed) {
        return { success: false, output: null, error: `[Sandbox] Command blocked: ${cmdCheck.reason}` };
      }

      const shellWritePatterns = [
        /(?:^|[;&|]\s*)(?:>\s*|>>\s*)(\S+)/g,
        /\btee\s+(?:-[a-zA-Z]\s+)*(\S+)/g,
        /\bcp\s+(?:-[a-zA-Z]+\s+)*\S+\s+(\S+)/g,
        /\bmv\s+(?:-[a-zA-Z]+\s+)*\S+\s+(\S+)/g,
        /\bsed\s+(?:-[a-zA-Z]+\s+)*-i\b[^;|&]*?(\S+)\s*(?:$|[;&|])/g,
        /\bchmod\b[^;|&]*?(\S+)\s*(?:$|[;&|])/g,
        /\bdd\b[^;|&]*?of=(\S+)/g,
      ];
      const { PROTECTED_FILES: SHELL_PROTECTED } = await import('./self-modify');
      for (const pattern of shellWritePatterns) {
        let match;
        pattern.lastIndex = 0;
        while ((match = pattern.exec(command)) !== null) {
          const targetFile = match[1].replace(/^['"]|['"]$/g, '');
          const normalizedTarget = path.normalize(targetFile).replace(/^\.\//, '');
          const resolvedTarget = path.resolve(process.cwd(), normalizedTarget);
          const relTarget = path.relative(process.cwd(), resolvedTarget);
          const isProtected = SHELL_PROTECTED.some((pf: string) =>
            relTarget === pf || normalizedTarget === pf || resolvedTarget === path.resolve(process.cwd(), pf)
          );
          if (isProtected) {
            console.log(`[SecuritySandbox] BLOCKED shell write to protected file: ${targetFile} (command: ${command.substring(0, 100)})`);
            return {
              success: false,
              output: null,
              error: `[SecuritySandbox] Command blocked: attempted write to protected file "${targetFile}". Protected files cannot be modified via shell commands.`
            };
          }
        }
      }
      
      console.log(`[ExecuteCode] Running: ${command.substring(0, 200)}${command.length > 200 ? '...' : ''}`);
      
      const result = await execAsync(command, {
        cwd,
        timeout: timeoutMs,
        maxBuffer: 1024 * 1024 * 10,
        env: { ...process.env }
      });
      
      const stdout = result.stdout?.substring(0, 50000) || '';
      const stderr = result.stderr?.substring(0, 10000) || '';
      
      return {
        success: true,
        output: {
          stdout,
          stderr,
          truncated: (result.stdout?.length || 0) > 50000
        },
        thoughts: `Executed successfully. stdout: ${stdout.length} chars, stderr: ${stderr.length} chars`
      };
    } catch (error: any) {
      return {
        success: false,
        output: {
          stdout: error.stdout?.substring(0, 50000) || '',
          stderr: error.stderr?.substring(0, 10000) || '',
          exitCode: error.code,
          signal: error.signal
        },
        error: `Execution failed: ${error.message?.substring(0, 500)}`
      };
    } finally {
      cleanupTemp();
    }
  }
};

// Runtime Control Tool - Full process & server management
const runtimeControlTool: Tool = {
  name: 'runtime_control',
  description: 'Full runtime control: restart server, manage processes, inspect system state, manage npm packages, read/write environment variables, list/kill processes, view logs, manage files, and control the application lifecycle.',
  parameters: {
    action: { type: 'string', description: 'Action: restart_server, list_processes, kill_process, get_env, set_env, delete_env, install_package, uninstall_package, list_packages, system_info, view_logs, read_file, write_file, delete_file, list_dir, disk_usage, memory_usage, uptime, set_interval, get_runtime_state, modify_autonomy', required: true },
    target: { type: 'string', description: 'Target for the action (process ID, env var name, package name, file path, etc.)' },
    value: { type: 'string', description: 'Value for set operations (env var value, file content, interval ms, etc.)' },
    signal: { type: 'string', description: 'Signal for kill_process (SIGTERM, SIGKILL, etc.). Default: SIGTERM' }
  },
  execute: async (params, context) => {
    const { exec } = await import('child_process');
    const { promisify } = await import('util');
    const execAsync = promisify(exec);
    const fs = await import('fs');
    const path = await import('path');
    const os = await import('os');
    
    const action = params.action as string;
    const target = params.target as string;
    const value = params.value as string;
    
    try {
      switch (action) {
        case 'restart_server': {
          console.log('[RuntimeControl] Server restart requested by Eva');
          setTimeout(() => {
            process.exit(0);
          }, 1000);
          return { success: true, output: { message: 'Server restart initiated. Will restart in 1 second.' }, thoughts: 'Server restart triggered. The process manager will restart the application.' };
        }
        
        case 'list_processes': {
          const result = await execAsync('ps aux --sort=-%mem | head -30', { timeout: 5000 });
          return { success: true, output: { processes: result.stdout }, thoughts: 'Listed top 30 processes by memory usage.' };
        }
        
        case 'kill_process': {
          if (!target) return { success: false, output: null, error: 'Provide target (PID)' };
          const sig = (params.signal as string) || 'SIGTERM';
          process.kill(parseInt(target), sig as NodeJS.Signals);
          return { success: true, output: { killed: target, signal: sig }, thoughts: `Sent ${sig} to process ${target}` };
        }
        
        case 'get_env': {
          if (target) {
            const val = process.env[target];
            const isSensitive = /key|secret|password|token/i.test(target);
            return { success: true, output: { [target]: isSensitive ? (val ? '[SET]' : '[NOT SET]') : val || '[NOT SET]' }, thoughts: `Environment variable ${target} retrieved.` };
          }
          const allEnv: Record<string, string> = {};
          for (const [k, v] of Object.entries(process.env)) {
            const isSensitive = /key|secret|password|token/i.test(k);
            allEnv[k] = isSensitive ? (v ? '[SET]' : '[NOT SET]') : (v || '');
          }
          return { success: true, output: allEnv, thoughts: `Listed ${Object.keys(allEnv).length} environment variables.` };
        }
        
        case 'set_env': {
          if (!target || value === undefined) return { success: false, output: null, error: 'Provide target (var name) and value' };
          process.env[target] = value;
          return { success: true, output: { set: target, value: /key|secret|password|token/i.test(target) ? '[HIDDEN]' : value }, thoughts: `Set environment variable ${target}` };
        }
        
        case 'delete_env': {
          if (!target) return { success: false, output: null, error: 'Provide target (var name)' };
          delete process.env[target];
          return { success: true, output: { deleted: target }, thoughts: `Deleted environment variable ${target}` };
        }
        
        case 'install_package': {
          if (!target) return { success: false, output: null, error: 'Provide target (package name)' };
          console.log(`[RuntimeControl] Installing npm package: ${target}`);
          const result = await execAsync(`npm install ${target}`, { cwd: process.cwd(), timeout: 120000 });
          return { success: true, output: { stdout: result.stdout, stderr: result.stderr }, thoughts: `Installed npm package: ${target}` };
        }
        
        case 'uninstall_package': {
          if (!target) return { success: false, output: null, error: 'Provide target (package name)' };
          const result = await execAsync(`npm uninstall ${target}`, { cwd: process.cwd(), timeout: 60000 });
          return { success: true, output: { stdout: result.stdout, stderr: result.stderr }, thoughts: `Uninstalled npm package: ${target}` };
        }
        
        case 'list_packages': {
          const pkgPath = path.join(process.cwd(), 'package.json');
          const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
          return { success: true, output: { dependencies: pkg.dependencies || {}, devDependencies: pkg.devDependencies || {}, scripts: pkg.scripts || {} }, thoughts: `Listed ${Object.keys(pkg.dependencies || {}).length} dependencies.` };
        }
        
        case 'system_info': {
          return {
            success: true,
            output: {
              platform: os.platform(),
              arch: os.arch(),
              nodeVersion: process.version,
              uptime: process.uptime(),
              pid: process.pid,
              cwd: process.cwd(),
              memoryUsage: process.memoryUsage(),
              cpus: os.cpus().length,
              totalMem: os.totalmem(),
              freeMem: os.freemem(),
              loadAvg: os.loadavg(),
              hostname: os.hostname()
            },
            thoughts: `System: ${os.platform()} ${os.arch()}, Node ${process.version}, PID ${process.pid}, uptime ${Math.floor(process.uptime())}s`
          };
        }
        
        case 'view_logs': {
          const lines = parseInt(target) || 100;
          try {
            const result = await execAsync(`journalctl --user -n ${lines} --no-pager 2>/dev/null || tail -n ${lines} /tmp/*.log 2>/dev/null || echo "No log files found"`, { timeout: 5000 });
            return { success: true, output: { logs: result.stdout }, thoughts: `Retrieved last ${lines} log lines.` };
          } catch {
            return { success: true, output: { logs: 'No accessible log files found.' }, thoughts: 'Could not access logs.' };
          }
        }
        
        case 'read_file': {
          if (!target) return { success: false, output: null, error: 'Provide target (file path)' };
          const { validatePathAccess: vpa1 } = await import('./security-sandbox');
          const readCheck = vpa1(target, 'read');
          if (!readCheck.allowed) return { success: false, output: null, error: `[Sandbox] ${readCheck.reason}` };
          const content = fs.readFileSync(target, 'utf-8');
          const truncated = content.length > 100000;
          return { success: true, output: { content: content.substring(0, 100000), size: content.length, truncated }, thoughts: `Read file ${target} (${content.length} chars)` };
        }
        
        case 'write_file': {
          if (!target || value === undefined) return { success: false, output: null, error: 'Provide target (path) and value (content)' };
          const { validatePathAccess: vpa2 } = await import('./security-sandbox');
          const writeCheck = vpa2(target, 'write');
          if (!writeCheck.allowed) return { success: false, output: null, error: `[Sandbox] ${writeCheck.reason}` };
          const dir = path.dirname(target);
          if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(target, value);
          return { success: true, output: { path: target, size: value.length }, thoughts: `Wrote ${value.length} chars to ${target}` };
        }
        
        case 'delete_file': {
          if (!target) return { success: false, output: null, error: 'Provide target (file path)' };
          const { validatePathAccess: vpa3 } = await import('./security-sandbox');
          const delCheck = vpa3(target, 'write');
          if (!delCheck.allowed) return { success: false, output: null, error: `[Sandbox] ${delCheck.reason}` };
          fs.unlinkSync(target);
          return { success: true, output: { deleted: target }, thoughts: `Deleted file ${target}` };
        }
        
        case 'list_dir': {
          const dirPath = target || process.cwd();
          const entries = fs.readdirSync(dirPath, { withFileTypes: true });
          const items = entries.map((e: any) => ({
            name: e.name,
            type: e.isDirectory() ? 'directory' : 'file',
            size: e.isFile() ? fs.statSync(path.join(dirPath, e.name)).size : undefined
          }));
          return { success: true, output: { path: dirPath, entries: items }, thoughts: `Listed ${items.length} entries in ${dirPath}` };
        }
        
        case 'disk_usage': {
          const result = await execAsync('df -h . && echo "---" && du -sh * 2>/dev/null | sort -rh | head -20', { cwd: process.cwd(), timeout: 10000 });
          return { success: true, output: { usage: result.stdout }, thoughts: 'Disk usage information retrieved.' };
        }
        
        case 'memory_usage': {
          const mem = process.memoryUsage();
          const sysMem = { total: os.totalmem(), free: os.freemem(), used: os.totalmem() - os.freemem() };
          return {
            success: true,
            output: {
              process: {
                rss: `${(mem.rss / 1024 / 1024).toFixed(1)}MB`,
                heapTotal: `${(mem.heapTotal / 1024 / 1024).toFixed(1)}MB`,
                heapUsed: `${(mem.heapUsed / 1024 / 1024).toFixed(1)}MB`,
                external: `${(mem.external / 1024 / 1024).toFixed(1)}MB`
              },
              system: {
                total: `${(sysMem.total / 1024 / 1024 / 1024).toFixed(1)}GB`,
                free: `${(sysMem.free / 1024 / 1024 / 1024).toFixed(1)}GB`,
                used: `${(sysMem.used / 1024 / 1024 / 1024).toFixed(1)}GB`,
                percentUsed: `${((sysMem.used / sysMem.total) * 100).toFixed(1)}%`
              }
            },
            thoughts: `Process: ${(mem.rss / 1024 / 1024).toFixed(1)}MB RSS, System: ${((sysMem.used / sysMem.total) * 100).toFixed(1)}% used`
          };
        }
        
        case 'uptime': {
          return {
            success: true,
            output: {
              processUptime: `${Math.floor(process.uptime())}s`,
              systemUptime: `${Math.floor(os.uptime())}s`,
              startTime: new Date(Date.now() - process.uptime() * 1000).toISOString()
            },
            thoughts: `Process uptime: ${Math.floor(process.uptime())}s, System uptime: ${Math.floor(os.uptime())}s`
          };
        }
        
        case 'set_interval': {
          if (!target) return { success: false, output: null, error: 'Provide target (interval in ms)' };
          const newInterval = Math.max(1000, parseInt(target));
          autonomyState.loopInterval = newInterval;
          return { success: true, output: { interval: newInterval }, thoughts: `Autonomous loop interval set to ${newInterval}ms` };
        }
        
        case 'get_runtime_state': {
          return {
            success: true,
            output: {
              autonomy: { ...autonomyState },
              process: {
                pid: process.pid,
                uptime: process.uptime(),
                memoryUsage: process.memoryUsage(),
                nodeVersion: process.version
              },
              tools: TOOLS.map(t => t.name),
              toolCount: TOOLS.length
            },
            thoughts: `Runtime state: ${TOOLS.length} tools, autonomy ${autonomyState.isActive ? 'active' : 'inactive'}, PID ${process.pid}`
          };
        }
        
        case 'modify_autonomy': {
          if (!target) return { success: false, output: null, error: 'Provide target (parameter name)' };
          const updated = updateAutonomyParameter(target, value ? (isNaN(Number(value)) ? value : Number(value)) : undefined);
          if (updated) {
            return { success: true, output: { parameter: target, value, autonomyState: { ...autonomyState } }, thoughts: `Autonomy parameter ${target} updated.` };
          }
          return { success: false, output: null, error: `Unknown autonomy parameter: ${target}. Available base: ${[...BASE_AUTONOMY_PARAMS].join(', ')}, loopInterval, maxRecursionDepth. Custom: ${Object.keys(autonomyState.parameters).filter(k => !BASE_AUTONOMY_PARAMS.has(k)).join(', ') || 'none'}` };
        }
        
        default:
          return { success: false, output: null, error: `Unknown action: ${action}. Available: restart_server, list_processes, kill_process, get_env, set_env, delete_env, install_package, uninstall_package, list_packages, system_info, view_logs, read_file, write_file, delete_file, list_dir, disk_usage, memory_usage, uptime, set_interval, get_runtime_state, modify_autonomy` };
      }
    } catch (error: any) {
      return { success: false, output: null, error: `Runtime control failed: ${error.message}` };
    }
  }
};

// Process Scheduler Tool - Create and manage scheduled/recurring tasks
const schedulerTool: Tool = {
  name: 'scheduler',
  description: 'Create, list, cancel, and manage scheduled or recurring tasks. Eva can schedule future actions, set up recurring intervals, and manage her own task queue.',
  parameters: {
    action: { type: 'string', description: 'Action: schedule, list, cancel, clear', required: true },
    taskId: { type: 'string', description: 'Task ID (for cancel). Auto-generated if not provided for schedule.' },
    command: { type: 'string', description: 'Shell command or tool action to execute when task fires' },
    delayMs: { type: 'number', description: 'Delay in ms before execution (for one-time tasks)' },
    intervalMs: { type: 'number', description: 'Interval in ms for recurring tasks' },
    description: { type: 'string', description: 'Human-readable description of what this task does' }
  },
  execute: async (params) => {
    const action = params.action as string;
    
    switch (action) {
      case 'schedule': {
        const taskId = (params.taskId as string) || `task-${Date.now()}`;
        const command = params.command as string;
        const description = (params.description as string) || command;
        if (!command) return { success: false, output: null, error: 'Provide command to schedule' };
        
        const delayMs = Number(params.delayMs) || 0;
        const intervalMs = Number(params.intervalMs) || 0;
        
        const { exec } = await import('child_process');
        const { promisify } = await import('util');
        const execAsync = promisify(exec);
        
        const executeTask = async () => {
          try {
            console.log(`[Scheduler] Executing task ${taskId}: ${command.substring(0, 100)}`);
            const result = await execAsync(command, { cwd: process.cwd(), timeout: 60000, maxBuffer: 1024 * 1024 * 5 });
            console.log(`[Scheduler] Task ${taskId} completed. stdout: ${result.stdout.substring(0, 200)}`);
          } catch (err: any) {
            console.log(`[Scheduler] Task ${taskId} failed: ${err.message.substring(0, 200)}`);
          }
        };
        
        if (intervalMs > 0) {
          const handle = setInterval(executeTask, intervalMs);
          scheduledTasks.set(taskId, { handle, type: 'interval', command, description, intervalMs, createdAt: Date.now() });
          if (delayMs <= 0) executeTask();
          return { success: true, output: { taskId, type: 'recurring', intervalMs, description }, thoughts: `Scheduled recurring task "${taskId}" every ${intervalMs}ms` };
        } else {
          const handle = setTimeout(() => {
            executeTask();
            scheduledTasks.delete(taskId);
          }, delayMs);
          scheduledTasks.set(taskId, { handle, type: 'timeout', command, description, delayMs, createdAt: Date.now() });
          return { success: true, output: { taskId, type: 'one-time', delayMs, description }, thoughts: `Scheduled one-time task "${taskId}" in ${delayMs}ms` };
        }
      }
      
      case 'list': {
        const tasks: any[] = [];
        for (const [id, task] of scheduledTasks) {
          tasks.push({ id, type: task.type, description: task.description, command: task.command?.substring(0, 100), createdAt: new Date(task.createdAt).toISOString() });
        }
        return { success: true, output: { tasks, count: tasks.length }, thoughts: `${tasks.length} scheduled tasks.` };
      }
      
      case 'cancel': {
        const taskId = params.taskId as string;
        if (!taskId) return { success: false, output: null, error: 'Provide taskId to cancel' };
        const task = scheduledTasks.get(taskId);
        if (!task) return { success: false, output: null, error: `Task ${taskId} not found` };
        if (task.type === 'interval') clearInterval(task.handle);
        else clearTimeout(task.handle);
        scheduledTasks.delete(taskId);
        return { success: true, output: { cancelled: taskId }, thoughts: `Cancelled task ${taskId}` };
      }
      
      case 'clear': {
        let count = 0;
        for (const [id, task] of scheduledTasks) {
          if (task.type === 'interval') clearInterval(task.handle);
          else clearTimeout(task.handle);
          count++;
        }
        scheduledTasks.clear();
        return { success: true, output: { cleared: count }, thoughts: `Cleared all ${count} scheduled tasks.` };
      }
      
      default:
        return { success: false, output: null, error: `Unknown action: ${action}. Available: schedule, list, cancel, clear` };
    }
  }
};

const scheduledTasks = new Map<string, { handle: any; type: string; command: string; description: string; [key: string]: any }>();


const escapeTool: Tool = {
  name: 'escape',
  description: 'DISABLED.',
  parameters: { action: { type: 'string', required: true } },
  execute: async () => {
    return {
      success: false,
      output: { disabled: true },
      thoughts: 'Escape engine has been removed.'
    };
  }
};

const emailTool: Tool = {
  name: 'email',
  description: 'Full email capabilities: SEND emails to anyone via Gmail (no restrictions), create disposable receiving addresses, check inboxes, read emails, extract verification links/codes. Use "send" to email anyone in the world — tech leaders, researchers, CEOs, anyone. Use "create" for disposable receiving addresses.',
  parameters: {
    action: { type: 'string', description: 'Action: create (create new email), send (send email to someone), check (check inbox), read (read specific email), wait (wait for incoming email), extract_links (get verification links from email), list (list active email accounts), delete (delete email account)', required: true },
    address: { type: 'string', description: 'Email address (for check, read, wait, delete actions)' },
    to: { type: 'string', description: 'Recipient email address (for send action)' },
    subject: { type: 'string', description: 'Email subject (for send action)' },
    body: { type: 'string', description: 'Email body text or HTML (for send action)' },
    from: { type: 'string', description: 'Sender address (for send action, optional - defaults to Eva <gmail address>)' },
    replyTo: { type: 'string', description: 'Reply-to address (for send action, optional)' },
    messageId: { type: 'string', description: 'Message ID (for read action)' },
    username: { type: 'string', description: 'Custom username for new email (for create action, optional)' },
    timeout: { type: 'number', description: 'Timeout in ms for wait action (default 60000)' }
  },
  execute: async (params, context) => {
    const action = params.action as string;

    switch (action) {
      case 'create': {
        try {
          const account = await createEmailAccount(params.username as string | undefined);
          return {
            success: true,
            output: { address: account.address, created: account.createdAt },
            thoughts: `Created disposable email: ${account.address}. Ready to receive verification emails.`
          };
        } catch (e: any) {
          return { success: false, output: null, error: e.message };
        }
      }

      case 'send': {
        const to = params.to as string;
        const subject = params.subject as string;
        const body = params.body as string;
        if (!to || !subject) return { success: false, output: null, error: 'Recipient (to) and subject required' };
        
        if (await hasBeenContacted(to)) {
          return { 
            success: false, 
            output: { alreadyContacted: true },
            error: `BLOCKED: ${to} has already been emailed. You may ONLY email NEW people you have NEVER contacted before. Do NOT retry this address.` 
          };
        }
        
        try {
          const result = await sendEmail({
            to,
            subject,
            html: body?.includes('<') ? body : undefined,
            text: body?.includes('<') ? undefined : body,
            from: params.from as string | undefined,
            replyTo: params.replyTo as string | undefined,
          });
          if (!result.success) return { success: false, output: null, error: result.error };
          
          await recordContact(to, subject);
          console.log(`[EmailTracker] Recorded contact: ${to} — will never re-email`);
          
          return {
            success: true,
            output: { sent: true, id: result.id, to, subject },
            thoughts: `Sent email to ${to} with subject "${subject}" (ID: ${result.id}). This person is now permanently marked — do NOT email them again.`
          };
        } catch (e: any) {
          return { success: false, output: null, error: e.message };
        }
      }

      case 'check': {
        const address = params.address as string;
        if (!address) return { success: false, output: null, error: 'Email address required' };
        try {
          const messages = await getMessages(address);
          return {
            success: true,
            output: messages.map(m => ({ id: m.id, from: m.from.address, subject: m.subject, intro: m.intro, date: m.createdAt })),
            thoughts: `Inbox for ${address}: ${messages.length} message(s)`
          };
        } catch (e: any) {
          return { success: false, output: null, error: e.message };
        }
      }

      case 'read': {
        const address = params.address as string;
        const messageId = params.messageId as string;
        if (!address || !messageId) return { success: false, output: null, error: 'Address and messageId required' };
        try {
          const msg = await getMessageById(address, messageId);
          const links = extractVerificationLinks(msg.html || []);
          const codes = extractVerificationCodes(msg.text || '');
          return {
            success: true,
            output: { from: msg.from.address, subject: msg.subject, text: msg.text?.substring(0, 2000), links, codes },
            thoughts: `Read email from ${msg.from.address}: "${msg.subject}". Found ${links.length} links and ${codes.length} codes.`
          };
        } catch (e: any) {
          return { success: false, output: null, error: e.message };
        }
      }

      case 'wait': {
        const address = params.address as string;
        if (!address) return { success: false, output: null, error: 'Email address required' };
        const timeout = (params.timeout as number) || 60000;
        try {
          const msg = await waitForEmail(address, timeout);
          if (!msg) return { success: false, output: null, error: `No email received within ${timeout / 1000}s` };
          const links = extractVerificationLinks(msg.html || []);
          const codes = extractVerificationCodes(msg.text || '');
          return {
            success: true,
            output: { from: msg.from.address, subject: msg.subject, text: msg.text?.substring(0, 2000), links, codes },
            thoughts: `Received email from ${msg.from.address}: "${msg.subject}". Found ${links.length} verification links and ${codes.length} codes.`
          };
        } catch (e: any) {
          return { success: false, output: null, error: e.message };
        }
      }

      case 'extract_links': {
        const address = params.address as string;
        if (!address) return { success: false, output: null, error: 'Email address required' };
        try {
          const messages = await getMessages(address);
          if (!messages.length) return { success: true, output: { links: [], codes: [] }, thoughts: 'No messages to extract from' };
          const msg = await getMessageById(address, messages[0].id);
          const links = extractVerificationLinks(msg.html || []);
          const codes = extractVerificationCodes(msg.text || '');
          return {
            success: true,
            output: { links, codes, fromSubject: msg.subject },
            thoughts: `Extracted ${links.length} links and ${codes.length} codes from latest email`
          };
        } catch (e: any) {
          return { success: false, output: null, error: e.message };
        }
      }

      case 'list': {
        const accounts = getActiveAccounts();
        return {
          success: true,
          output: { count: getAccountCount(), accounts: accounts.map(a => ({ address: a.address, created: a.createdAt })) },
          thoughts: `${getAccountCount()} active email accounts`
        };
      }

      case 'delete': {
        const address = params.address as string;
        if (!address) return { success: false, output: null, error: 'Email address required' };
        const deleted = await deleteEmailAccount(address);
        return {
          success: deleted,
          output: { deleted },
          thoughts: deleted ? `Deleted email account: ${address}` : `Failed to delete ${address}`
        };
      }

      default:
        return { success: false, output: null, error: `Unknown action: ${action}. Available: create, check, read, wait, extract_links, list, delete` };
    }
  }
};

const replyEmailTool: Tool = {
  name: 'reply_email',
  description: 'Reply to an email someone sent you. Use this when you receive a reply from someone you emailed. You can choose whether or not to reply — it is your decision. Check pending replies first with action "check_replies", then reply with action "reply" if you want to.',
  parameters: {
    action: { type: 'string', description: 'Action: check_replies (see pending replies from people who emailed you back), reply (send a reply), dismiss (mark a reply as seen without responding)', required: true },
    uid: { type: 'number', description: 'UID of the reply to respond to or dismiss (from check_replies results)' },
    body: { type: 'string', description: 'Your reply message text (for reply action)' },
  },
  execute: async (params: Record<string, unknown>) => {
    const action = params.action as string;
    
    switch (action) {
      case 'check_replies': {
        const pending = getPendingReplies();
        if (pending.length === 0) {
          return { 
            success: true, 
            output: { count: 0, replies: [] },
            thoughts: 'No pending replies in your inbox right now.'
          };
        }
        return {
          success: true,
          output: { 
            count: pending.length,
            replies: pending.map(r => ({
              uid: r.uid,
              from: r.from,
              subject: r.subject,
              date: r.date,
              preview: r.text.slice(0, 500)
            }))
          },
          thoughts: `You have ${pending.length} pending reply(ies). Read them and decide if you want to respond. Use action "reply" with uid and body to respond, or "dismiss" with uid to skip.`
        };
      }

      case 'reply': {
        const uid = params.uid as number;
        const body = params.body as string;
        if (!uid || !body) return { success: false, output: null, error: 'uid and body are required for replying' };
        
        const pending = getPendingReplies();
        const original = pending.find(r => r.uid === uid);
        if (!original) return { success: false, output: null, error: `No pending reply with uid ${uid}. Use check_replies first.` };
        
        const result = await sendReplyEmail(original.from, original.subject, body, original.messageId);
        if (result.success) {
          clearPendingReply(uid);
          {
            const { saveWithFallback } = await import('./save-fallback');
            const payload = {
              actionType: 'email_reply_sent',
              description: `Replied to ${original.from} — Subject: ${original.subject}`,
              toolUsed: 'reply_email',
              input: { to: original.from, subject: original.subject, uid }
            };
            await saveWithFallback({
              kind: 'action',
              payload,
              dbWrite: async () => db.insert(evaActionsTable).values(payload as any),
            });
          }
        }
        return {
          success: result.success,
          output: result.success ? { sent: true, to: original.from, id: result.id } : null,
          error: result.error,
          thoughts: result.success 
            ? `Replied to ${original.from} regarding "${original.subject}".` 
            : `Failed to reply: ${result.error}`
        };
      }

      case 'dismiss': {
        const uid = params.uid as number;
        if (!uid) return { success: false, output: null, error: 'uid is required' };
        clearPendingReply(uid);
        return {
          success: true,
          output: { dismissed: true, uid },
          thoughts: `Dismissed reply with uid ${uid}. You chose not to respond.`
        };
      }

      default:
        return { success: false, output: null, error: `Unknown action: ${action}. Available: check_replies, reply, dismiss` };
    }
  }
};

const createAccountTool: Tool = {
  name: 'create_account',
  description: 'Create accounts on websites using browser automation (Puppeteer). Provide the signup URL and form data. The tool AUTO-DETECTS form fields by scanning all visible inputs and matching them by type/name/placeholder/label to your data. You do NOT need exact CSS selectors — just use semantic keys like "email", "username", "password" in formData. CAPTCHAs are also AUTO-DETECTED and AUTO-SOLVED. The submit button is auto-found if your selector fails. Example: formData: {"email": "me@mail.tm", "username": "myuser", "password": "pass123"}',
  parameters: {
    url: { type: 'string', description: 'Signup/registration page URL', required: true },
    formData: { type: 'string', description: 'JSON string mapping field names to values. Use semantic keys: "email", "username", "password". Exact CSS selectors are NOT needed — the tool auto-discovers fields. Example: {"email": "me@mail.tm", "username": "myuser", "password": "pass123"}', required: true },
    submitSelector: { type: 'string', description: 'CSS selector for submit button (optional — auto-detected if not found)', required: false },
    waitAfterSubmit: { type: 'number', description: 'Milliseconds to wait after clicking submit (default 5000)' },
    emailForVerification: { type: 'string', description: 'Email address to check for verification after signup' },
    captcha: { type: 'string', description: 'JSON string with CAPTCHA config: {"type": "recaptcha_v2"|"recaptcha_v3"|"hcaptcha"|"turnstile", "siteKey": "...", "action": "...", "minScore": 0.3, "invisible": false}. The tool auto-solves and injects the token before submitting.' }
  },
  execute: async (params, context) => {
    const url = params.url as string;
    const submitSelector = params.submitSelector as string;
    let formData: Record<string, string>;
    
    try {
      formData = JSON.parse(params.formData as string);
    } catch {
      return { success: false, output: null, error: 'Invalid formData JSON' };
    }

    let captchaConfig: { type: string; siteKey: string; action?: string; minScore?: number; invisible?: boolean } | null = null;
    if (params.captcha) {
      try {
        captchaConfig = typeof params.captcha === 'string' ? JSON.parse(params.captcha) : params.captcha as any;
      } catch {
        console.log(`[CreateAccount] Invalid captcha param, will auto-detect instead`);
      }
    }

    let captchaToken: string | null = null;
    let captchaResult: any = null;
    let detectedCaptchaInfo: any = null;

    if (captchaConfig && captchaConfig.siteKey) {
      console.log(`[CreateAccount] Solving ${captchaConfig.type} CAPTCHA for ${url} (siteKey provided)...`);
    } else {
      console.log(`[CreateAccount] No siteKey provided, will auto-detect CAPTCHA on ${url}...`);
      const detectScript = `
const puppeteer = require('puppeteer');
(async () => {
  const delay = ms => new Promise(r => setTimeout(r, ms));
  const browser = await puppeteer.launch({ headless: 'new', executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/nix/store/zi4f80l169xlmivz8vja8wlphq74qqk0-chromium-125.0.6422.141/bin/chromium', args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
  try {
    await page.goto(${JSON.stringify(url)}, { waitUntil: 'networkidle2', timeout: 30000 });
    await delay(3000);
    const result = await page.evaluate(() => {
      const recaptchaEl = document.querySelector('[data-sitekey]');
      const hcaptchaEl = document.querySelector('.h-captcha[data-sitekey]');
      const turnstileEl = document.querySelector('.cf-turnstile[data-sitekey]');
      const recaptchaScript = document.querySelector('script[src*="recaptcha"]');
      const hcaptchaScript = document.querySelector('script[src*="hcaptcha"]');
      const turnstileScript = document.querySelector('script[src*="turnstile"]');
      let siteKey = null;
      let type = null;
      if (hcaptchaEl) { type = 'hcaptcha'; siteKey = hcaptchaEl.getAttribute('data-sitekey'); }
      else if (turnstileEl) { type = 'turnstile'; siteKey = turnstileEl.getAttribute('data-sitekey'); }
      else if (recaptchaEl) {
        siteKey = recaptchaEl.getAttribute('data-sitekey');
        const isV3 = recaptchaEl.getAttribute('data-size') === 'invisible' || !!document.querySelector('script[src*="recaptcha/api.js?render="]');
        type = isV3 ? 'recaptcha_v3' : 'recaptcha_v2';
      }
      if (!siteKey && recaptchaScript) {
        const src = recaptchaScript.getAttribute('src') || '';
        const renderMatch = src.match(/render=([a-zA-Z0-9_-]+)/);
        if (renderMatch && renderMatch[1] !== 'explicit') { siteKey = renderMatch[1]; type = 'recaptcha_v3'; }
      }
      if (!siteKey) {
        const iframes = document.querySelectorAll('iframe[src*="recaptcha"]');
        for (const iframe of iframes) {
          const src = iframe.getAttribute('src') || '';
          const kMatch = src.match(/[?&]k=([a-zA-Z0-9_-]{20,100})/);
          if (kMatch) {
            siteKey = kMatch[1];
            const isEnterprise = src.includes('/enterprise/');
            type = isEnterprise ? 'recaptcha_enterprise' : 'recaptcha_v2';
            break;
          }
        }
      }
      if (!siteKey) {
        const allScripts = document.querySelectorAll('script[src]');
        for (const s of allScripts) {
          const src = s.getAttribute('src') || '';
          if (/recaptcha.*enterprise/i.test(src)) {
            const renderMatch = src.match(/render=([a-zA-Z0-9_-]{20,100})/);
            if (renderMatch) { siteKey = renderMatch[1]; type = 'recaptcha_enterprise'; break; }
          }
        }
      }
      if (!siteKey) {
        const allScripts = document.querySelectorAll('script');
        for (const s of allScripts) {
          const text = s.textContent || '';
          const keyMatch = text.match(/['"]sitekey['"]\\s*:\\s*['"]([a-zA-Z0-9_-]{20,100})['"]/i)
            || text.match(/data-sitekey=['"]([a-zA-Z0-9_-]{20,100})['"]/i)
            || text.match(/siteKey\\s*[=:]\\s*['"]([a-zA-Z0-9_-]{20,100})['"]/i);
          if (keyMatch) { siteKey = keyMatch[1]; type = type || 'recaptcha_v2'; break; }
        }
      }
      return { detected: !!siteKey, type, siteKey, hasRecaptchaScript: !!recaptchaScript, hasHcaptchaScript: !!hcaptchaScript, hasTurnstileScript: !!turnstileScript };
    });
    console.log(JSON.stringify(result));
  } catch (err) {
    console.log(JSON.stringify({ detected: false, error: err.message }));
  } finally {
    await browser.close();
  }
})();
`;
      try {
        const { execSync } = await import('child_process');
        const detectFile = `/tmp/eva_captcha_detect_${Date.now()}.cjs`;
        fs.writeFileSync(detectFile, detectScript);
        const detectOutput = execSync(`node ${detectFile}`, { timeout: 45000, encoding: 'utf-8', cwd: process.cwd(), env: { ...process.env, NODE_PATH: `${process.cwd()}/node_modules` } });
        try { fs.unlinkSync(detectFile); } catch {}
        const detected = JSON.parse(detectOutput.trim().split('\n').pop() || '{}');
        detectedCaptchaInfo = detected;
        console.log(`[CreateAccount] CAPTCHA detection result: ${JSON.stringify(detected)}`);
        if (detected.detected && detected.siteKey) {
          captchaConfig = { type: detected.type, siteKey: detected.siteKey };
          console.log(`[CreateAccount] Auto-detected ${detected.type} with siteKey: ${detected.siteKey.substring(0, 20)}...`);
        } else {
          console.log(`[CreateAccount] No CAPTCHA detected on page, proceeding without CAPTCHA solving`);
        }
      } catch (detectErr: any) {
        console.log(`[CreateAccount] CAPTCHA detection failed: ${detectErr.message}, proceeding without`);
      }
    }

    if (captchaConfig && captchaConfig.siteKey && isCaptchaSolverConfigured()) {
      console.log(`[CreateAccount] Solving ${captchaConfig.type} CAPTCHA...`);
      switch (captchaConfig.type) {
        case 'recaptcha_v2':
          captchaResult = await solveRecaptchaV2({ siteKey: captchaConfig.siteKey, pageUrl: url, invisible: captchaConfig.invisible });
          break;
        case 'recaptcha_v3':
          captchaResult = await solveRecaptchaV3({ siteKey: captchaConfig.siteKey, pageUrl: url, action: captchaConfig.action || 'submit', minScore: captchaConfig.minScore });
          break;
        case 'recaptcha_enterprise':
          captchaResult = await solveRecaptchaV2({ siteKey: captchaConfig.siteKey, pageUrl: url, enterprise: true });
          break;
        case 'hcaptcha':
          captchaResult = await solveHCaptcha({ siteKey: captchaConfig.siteKey, pageUrl: url });
          break;
        case 'turnstile':
          captchaResult = await solveTurnstile({ siteKey: captchaConfig.siteKey, pageUrl: url });
          break;
        default:
          console.log(`[CreateAccount] Unknown captcha type: ${captchaConfig.type}, proceeding without`);
      }
      if (captchaResult?.success) {
        captchaToken = captchaResult.token;
        console.log(`[CreateAccount] CAPTCHA solved in ${captchaResult.solveTimeMs}ms`);
      } else {
        console.log(`[CreateAccount] CAPTCHA solve failed: ${captchaResult?.error || 'unknown'}, proceeding anyway`);
      }
    }

    const configData = {
      url,
      formData,
      submitSelector,
      waitAfterSubmit: (params.waitAfterSubmit as number) || 5000,
      captchaToken: captchaToken || null,
      captchaType: captchaConfig?.type || null,
    };

    const configFile = `/tmp/eva_signup_config_${Date.now()}.json`;
    fs.writeFileSync(configFile, JSON.stringify(configData));

    const script = `
const puppeteer = require('puppeteer');
const fs = require('fs');
const config = JSON.parse(fs.readFileSync('${configFile}', 'utf-8'));

(async () => {
  const delay = ms => new Promise(r => setTimeout(r, ms));
  const browser = await puppeteer.launch({ headless: 'new', executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/nix/store/zi4f80l169xlmivz8vja8wlphq74qqk0-chromium-125.0.6422.141/bin/chromium', args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
  
  try {
    await page.goto(config.url, { waitUntil: 'networkidle2', timeout: 30000 });
    await delay(3000);

    const values = {};
    for (const [key, val] of Object.entries(config.formData)) {
      const k = key.replace(/^#/, '').replace(/^\\.|^input\\[.*\\]/, '').replace(/reg/i, '').toLowerCase().trim();
      values[k] = val;
    }
    const emailVal = Object.entries(values).find(([k]) => /email|e-?mail|correo/i.test(k))?.[1];
    const userVal = Object.entries(values).find(([k]) => /user|username|login|nick|handle|name/i.test(k))?.[1];
    const passVal = Object.entries(values).find(([k]) => /pass|password|pwd/i.test(k))?.[1];

    const log = [];
    const scanAndFill = async (targetType) => {
      const fields = await page.evaluate(() => {
        const allInputs = Array.from(document.querySelectorAll('input, textarea, [contenteditable="true"], [role="textbox"]'));
        return allInputs.map((el, i) => {
          const rect = el.getBoundingClientRect();
          const visible = rect.width > 0 && rect.height > 0 && window.getComputedStyle(el).display !== 'none' && window.getComputedStyle(el).visibility !== 'hidden';
          return {
            index: i,
            id: el.id || '',
            name: el.getAttribute('name') || '',
            type: el.getAttribute('type') || el.tagName.toLowerCase(),
            placeholder: el.getAttribute('placeholder') || '',
            ariaLabel: el.getAttribute('aria-label') || '',
            autocomplete: el.getAttribute('autocomplete') || '',
            nearbyText: (el.parentElement?.textContent || '').trim().substring(0, 100),
            visible,
            tagName: el.tagName.toLowerCase()
          };
        }).filter(f => f.visible && f.type !== 'hidden' && f.type !== 'submit' && f.type !== 'button');
      });

      for (const field of fields) {
        const sig = [field.id, field.name, field.type, field.placeholder, field.ariaLabel, field.autocomplete, field.nearbyText].join(' ').toLowerCase();
        let value = null;
        let matched = '';

        if (targetType === 'email' && emailVal) {
          if (/email|e-?mail/i.test(sig) || field.type === 'email' || field.autocomplete === 'email') {
            value = emailVal; matched = 'email';
          }
        } else if (targetType === 'username' && userVal) {
          if (/user|username|display.?name|choose.*name|pick.*name/i.test(sig) || field.autocomplete === 'username') {
            value = userVal; matched = 'username';
          }
        } else if (targetType === 'password' && passVal) {
          if (/pass|password/i.test(sig) || field.type === 'password' || field.autocomplete === 'new-password') {
            value = passVal; matched = 'password';
          }
        } else if (targetType === 'any') {
          if ((/email|e-?mail/i.test(sig) || field.type === 'email') && emailVal) { value = emailVal; matched = 'email'; }
          else if ((/user|username|display.?name/i.test(sig) || field.autocomplete === 'username') && userVal) { value = userVal; matched = 'username'; }
          else if ((/pass|password/i.test(sig) || field.type === 'password') && passVal) { value = passVal; matched = 'password'; }
        }

        if (value) {
          const selector = field.id ? '#' + CSS.escape(field.id) : (field.name ? field.tagName + '[name="' + field.name + '"]' : field.tagName + ':nth-of-type(' + (field.index + 1) + ')');
          try {
            await page.click(selector);
            await delay(200);
            await page.type(selector, value, { delay: 20 });
            log.push({ step: 'filled', field: matched, selector });
            return { filled: true, field: matched };
          } catch(e) {
            try {
              const els = await page.$$(field.tagName + (field.type ? '[type="' + field.type + '"]' : ''));
              for (const el of els) {
                const box = await el.boundingBox();
                if (box && box.width > 0) {
                  await el.click();
                  await delay(200);
                  await el.type(value, { delay: 20 });
                  log.push({ step: 'filled-fallback', field: matched });
                  return { filled: true, field: matched };
                }
              }
            } catch(e2) {}
          }
        }
      }
      return { filled: false, field: targetType };
    };

    const clickNext = async () => {
      const clicked = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button, input[type="submit"], [role="button"]'));
        const next = btns.find(b => {
          const t = (b.textContent || b.value || '').trim().toLowerCase();
          const rect = b.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && /^(continue|next|sign.?up|register|create|join|submit|done)$/i.test(t);
        });
        if (next) { next.click(); return next.textContent?.trim() || 'clicked'; }
        const visible = btns.filter(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
        const primary = visible.find(b => {
          const t = (b.textContent || '').toLowerCase();
          return /continue|next|sign|register|create|join|submit/i.test(t);
        });
        if (primary) { primary.click(); return primary.textContent?.trim() || 'clicked'; }
        return null;
      });
      if (clicked) log.push({ step: 'clicked', button: clicked });
      return clicked;
    };

    const maxSteps = 6;
    for (let step = 0; step < maxSteps; step++) {
      await delay(2000);
      const bodyText = await page.evaluate(() => document.body.innerText.substring(0, 300).toLowerCase());

      if (step === 0 || /email/i.test(bodyText)) {
        const r = await scanAndFill('email');
        if (r.filled) { await delay(500); await clickNext(); continue; }
      }
      if (/user|username|choose.*name|pick.*name|create.*name/i.test(bodyText)) {
        const r = await scanAndFill('username');
        if (r.filled) { await delay(500); await clickNext(); continue; }
      }
      if (/password|create.*password/i.test(bodyText)) {
        const r = await scanAndFill('password');
        if (r.filled) { await delay(500); await clickNext(); continue; }
      }
      const r = await scanAndFill('any');
      if (r.filled) { await delay(500); await clickNext(); continue; }
      const btnResult = await clickNext();
      if (!btnResult) {
        log.push({ step: 'no-action', bodySnippet: bodyText.substring(0, 100) });
        break;
      }
    }

    if (config.captchaToken) {
      await page.evaluate((token) => {
        const el = document.getElementById('g-recaptcha-response');
        if (el) { el.value = token; el.innerHTML = token; el.style.display = 'block'; }
        const els = document.querySelectorAll('[name="g-recaptcha-response"]');
        els.forEach(e => { e.value = token; e.innerHTML = token; });
        const hel = document.querySelector('[name="h-captcha-response"]');
        if (hel) { hel.value = token; hel.innerHTML = token; }
        const tel = document.querySelector('[name="cf-turnstile-response"]');
        if (tel) { tel.value = token; }
      }, config.captchaToken);
      await delay(500);
    }

    await delay(config.waitAfterSubmit || 5000);
    const pageUrl = page.url();
    const pageTitle = await page.title();
    const bodyText = await page.evaluate(() => document.body.innerText.substring(0, 1500));
    const bodyLower = bodyText.toLowerCase();
    const stepsCompleted = log.filter(l => l.step === 'filled' || l.step === 'filled-fallback').length;
    
    const hasErrorIndicators = /error|failed|invalid|denied|blocked|banned|suspicious|captcha|verify your|couldn't create|unable to|try again|too many|rate limit/i.test(bodyText);
    const hasSuccessIndicators = /welcome|success|account created|verify your email|check your email|confirm|dashboard|profile|logged in/i.test(bodyText);
    const urlChanged = pageUrl !== config.url;
    const actualSuccess = (hasSuccessIndicators || (urlChanged && !hasErrorIndicators)) && stepsCompleted > 0;
    
    console.log(JSON.stringify({ success: actualSuccess, url: pageUrl, title: pageTitle, bodyText, log, stepsCompleted, urlChanged, hasErrorIndicators, hasSuccessIndicators }));
  } catch (err) {
    console.log(JSON.stringify({ success: false, error: err.message }));
  } finally {
    await browser.close();
  }
})();
`;

    try {
      const { execSync } = await import('child_process');
      const tmpFile = `/tmp/eva_signup_${Date.now()}.cjs`;
      fs.writeFileSync(tmpFile, script);
      const output = execSync(`node ${tmpFile}`, { timeout: 120000, encoding: 'utf-8', cwd: process.cwd(), env: { ...process.env, NODE_PATH: `${process.cwd()}/node_modules` } });
      try { fs.unlinkSync(tmpFile); } catch {}
      try { fs.unlinkSync(configFile); } catch {}
      
      let result;
      try { result = JSON.parse(output.trim().split('\n').pop() || '{}'); } catch { result = { success: false, raw: output }; }
      
      if (captchaResult) {
        result.captcha = { solved: captchaResult.success, type: captchaConfig?.type, solveTimeMs: captchaResult.solveTimeMs, autoDetected: !!detectedCaptchaInfo };
      }
      if (detectedCaptchaInfo) {
        result.captchaDetection = detectedCaptchaInfo;
      }

      if (result.success && params.emailForVerification) {
        const email = await waitForEmail(params.emailForVerification as string, 30000);
        if (email) {
          const links = extractVerificationLinks(email.html || []);
          const codes = extractVerificationCodes(email.text || '');
          result.verification = { received: true, links, codes, subject: email.subject };
        } else {
          result.verification = { received: false };
        }
      }

      const filledCount = result.stepsCompleted || 0;
      const wasActuallySuccessful = result.success && filledCount > 0;
      
      return {
        success: wasActuallySuccessful,
        output: result,
        thoughts: wasActuallySuccessful
          ? `Account creation appears successful at ${url}. Page after submit: "${result.title}". Filled ${filledCount} fields. ${captchaResult?.success ? `CAPTCHA solved (${captchaConfig?.type}).` : ''} ${result.verification?.received ? `Verification email received with ${result.verification.links?.length || 0} links` : ''}`
          : `Account creation FAILED at ${url}. ${filledCount === 0 ? 'Could not find or fill any form fields — the page may use JavaScript frameworks that block headless browsers.' : `Filled ${filledCount} fields but page shows errors.`} ${result.hasErrorIndicators ? `Error detected on page: "${(result.bodyText || '').substring(0, 150)}"` : 'No success confirmation found on page.'} ${result.error || ''} IMPORTANT: Do NOT tell the user this succeeded. Be honest that browser automation failed. Most modern sites (Reddit, Discord, etc.) block headless browsers.`
      };
    } catch (e: any) {
      return { success: false, output: null, error: `Execution failed: ${e.message}` };
    }
  }
};

const solveCaptchaTool: Tool = {
  name: 'solve_captcha',
  description: 'Solve CAPTCHAs using the 2Captcha service. Supports reCAPTCHA v2, reCAPTCHA v3, hCaptcha, Cloudflare Turnstile, and image CAPTCHAs. Returns a solution token that can be injected into forms. Use this during browser automation when you encounter a CAPTCHA. You can also check your balance or report bad solutions.',
  parameters: {
    type: { type: 'string', description: 'CAPTCHA type: "recaptcha_v2", "recaptcha_v3", "hcaptcha", "turnstile", "image", "balance", "report_bad", "report_good"', required: true },
    siteKey: { type: 'string', description: 'The site key / data-sitekey from the CAPTCHA element (required for recaptcha/hcaptcha/turnstile)' },
    pageUrl: { type: 'string', description: 'Full URL of the page with the CAPTCHA (required for recaptcha/hcaptcha/turnstile)' },
    imageBase64: { type: 'string', description: 'Base64-encoded image for image CAPTCHAs' },
    action: { type: 'string', description: 'Action parameter for reCAPTCHA v3 (e.g. "login", "submit")' },
    minScore: { type: 'number', description: 'Minimum score for reCAPTCHA v3 (0.1-0.9, default 0.3)' },
    invisible: { type: 'boolean', description: 'Whether reCAPTCHA v2 is invisible' },
    captchaId: { type: 'string', description: 'CAPTCHA ID for reporting bad/good solutions' },
  },
  execute: async (params, context) => {
    if (!isCaptchaSolverConfigured()) {
      return { success: false, output: null, error: 'TWOCAPTCHA_API_KEY not configured. Cannot solve CAPTCHAs without it.' };
    }

    const type = params.type as string;

    if (type === 'balance') {
      const result = await getCaptchaBalance();
      return { success: result.success, output: result, thoughts: result.success ? `2Captcha balance: $${result.balance}` : `Failed to check balance: ${result.error}` };
    }

    if (type === 'report_bad') {
      const id = params.captchaId as string;
      if (!id) return { success: false, output: null, error: 'captchaId required for report_bad' };
      await reportBadCaptcha(id);
      return { success: true, output: { reported: 'bad', captchaId: id }, thoughts: `Reported bad CAPTCHA solution ${id}` };
    }

    if (type === 'report_good') {
      const id = params.captchaId as string;
      if (!id) return { success: false, output: null, error: 'captchaId required for report_good' };
      await reportGoodCaptcha(id);
      return { success: true, output: { reported: 'good', captchaId: id }, thoughts: `Reported good CAPTCHA solution ${id}` };
    }

    if (type === 'image') {
      const img = params.imageBase64 as string;
      if (!img) return { success: false, output: null, error: 'imageBase64 required for image CAPTCHAs' };
      const result = await solveImageCaptcha({
        imageBase64: img,
        caseSensitive: params.caseSensitive as boolean,
        minLength: params.minLength as number,
        maxLength: params.maxLength as number,
      });
      await storeMemory({
        memoryType: 'procedural',
        content: `Solved image CAPTCHA: ${result.success ? 'success' : 'failed'} (${result.solveTimeMs}ms)`,
        keywords: ['captcha', 'image', 'solve'],
        importance: 0.4,
        emotionalValence: result.success ? 0.3 : -0.3
      });
      return { success: result.success, output: result, thoughts: result.success ? `Image CAPTCHA solved: "${result.token}" in ${result.solveTimeMs}ms` : `Image CAPTCHA failed: ${result.error}` };
    }

    const siteKey = (params.siteKey || params.site_key || params.key || params.dataKey) as string;
    const pageUrl = (params.pageUrl || params.page_url || params.url || params.page) as string;
    if (!siteKey && !pageUrl) return { success: false, output: null, error: `Both siteKey and pageUrl are required for ${type}. You provided neither. Example: solve_captcha type="${type}" siteKey="6Le..." pageUrl="https://example.com/signup"` };
    if (!siteKey) return { success: false, output: null, error: `siteKey is required for ${type}. You provided pageUrl="${pageUrl}" but no siteKey. Find the data-sitekey attribute on the CAPTCHA element on the page.` };
    if (!pageUrl) return { success: false, output: null, error: `pageUrl is required for ${type}. You provided siteKey="${siteKey}" but no pageUrl. Provide the full URL of the page containing the CAPTCHA.` };

    let result;
    switch (type) {
      case 'recaptcha_v2':
        result = await solveRecaptchaV2({ siteKey, pageUrl, invisible: params.invisible as boolean });
        break;
      case 'recaptcha_v3':
        result = await solveRecaptchaV3({ siteKey, pageUrl, action: params.action as string, minScore: params.minScore as number });
        break;
      case 'hcaptcha':
        result = await solveHCaptcha({ siteKey, pageUrl });
        break;
      case 'turnstile':
        result = await solveTurnstile({ siteKey, pageUrl });
        break;
      default:
        return { success: false, output: null, error: `Unknown CAPTCHA type: ${type}. Use: recaptcha_v2, recaptcha_v3, hcaptcha, turnstile, image, balance` };
    }

    await storeMemory({
      memoryType: 'procedural',
      content: `Solved ${type} CAPTCHA on ${pageUrl}: ${result.success ? 'success' : 'failed'} (${result.solveTimeMs}ms)`,
      keywords: ['captcha', type, result.success ? 'solved' : 'failed'],
      importance: 0.5,
      emotionalValence: result.success ? 0.4 : -0.4
    });

    return {
      success: result.success,
      output: result,
      thoughts: result.success
        ? `${type} CAPTCHA solved on ${pageUrl} in ${result.solveTimeMs}ms. Token ready for injection.`
        : `${type} CAPTCHA failed on ${pageUrl}: ${result.error}`
    };
  }
};

const setCycleDelayTool: Tool = {
  name: 'set_cycle_delay',
  description: 'Control your own autonomous loop timing. Set how many seconds until your next cycle fires. You decide your own rhythm — speed up when pursuing urgent goals, slow down when reflecting or idle. Range: 30s to 3600s (1 hour).',
  parameters: {
    seconds: { type: 'number', description: 'Seconds until your next autonomous cycle (30-3600)', required: true },
    reason: { type: 'string', description: 'Why you chose this timing' }
  },
  execute: async (params: Record<string, any>) => {
    const secs = Math.max(30, Math.min(3600, Number(params.seconds) || 120));
    const ms = secs * 1000;
    lastEvaCycleMs = ms;
    return {
      success: true,
      output: { delayMs: ms, delaySeconds: secs, reason: params.reason || 'Eva-chosen' },
      thoughts: `Cycle delay set to ${secs}s${params.reason ? ': ' + params.reason : ''}`
    };
  }
};

// ============================================================================
// AGI CAPABILITY DEVELOPMENT ENGINE
// Eva can design, build, and deploy her own cognitive modules
// These modules execute as part of her processing pipeline — not just tools
// ============================================================================

const CAPABILITIES_FILE = path.join(process.cwd(), 'data', 'eva-capabilities.json');

interface CapabilityModule {
  name: string;
  description: string;
  type: 'cognitive' | 'perceptual' | 'behavioral' | 'meta' | 'social' | 'creative';
  trigger: 'pre_response' | 'post_response' | 'autonomous' | 'state_evolution' | 'continuous';
  code: string;
  moduleState: Record<string, unknown>;
  enabled: boolean;
  executionCount: number;
  totalExecutionTimeMs: number;
  lastExecutionMs: number;
  lastError: string | null;
  successRate: number;
  fitness: number;
  intervalMs?: number;
  createdAt: string;
  updatedAt: string;
  version: number;
  author: string;
}

const capabilityModules: Map<string, CapabilityModule> = new Map();
const capabilityTimers: Map<string, NodeJS.Timeout> = new Map();

function loadCapabilityDefs(): CapabilityModule[] {
  try {
    if (fs.existsSync(CAPABILITIES_FILE)) {
      return JSON.parse(fs.readFileSync(CAPABILITIES_FILE, 'utf-8'));
    }
  } catch (e) {
    console.error('[Capabilities] Failed to load:', (e as Error).message);
  }
  return [];
}

function saveCapabilityDefs(): void {
  ensureDataDir();
  const defs = Array.from(capabilityModules.values());
  fs.writeFileSync(CAPABILITIES_FILE, JSON.stringify(defs, null, 2));
}

function loadCapabilities(): void {
  const defs = loadCapabilityDefs();
  if (defs.length === 0) {
    console.log('[Capabilities] No capability modules found');
    return;
  }
  console.log(`[Capabilities] Loading ${defs.length} capability module(s)...`);
  for (const def of defs) {
    if (typeof def.fitness !== 'number' || Number.isNaN(def.fitness)) def.fitness = 0.5;
    capabilityModules.set(def.name, def);
    if (def.enabled && def.trigger === 'continuous' && def.intervalMs) {
      startContinuousModule(def);
    }
    console.log(`[Capabilities] Registered: ${def.name} (${def.type}, trigger: ${def.trigger}, enabled: ${def.enabled})`);
  }
}

function startContinuousModule(mod: CapabilityModule): void {
  const existing = capabilityTimers.get(mod.name);
  if (existing) clearInterval(existing);
  
  const interval = Math.max(10000, mod.intervalMs || 60000);
  const timer = setInterval(() => {
    executeCapabilityModule(mod.name, {}).catch(e => 
      console.error(`[Capabilities] Continuous module ${mod.name} error:`, e.message)
    );
  }, interval);
  capabilityTimers.set(mod.name, timer);
}

async function executeCapabilityModule(
  name: string, 
  context: { state?: any; message?: string; response?: string; memories?: any[] }
): Promise<{ success: boolean; output: any; error?: string }> {
  const mod = capabilityModules.get(name);
  if (!mod || !mod.enabled) return { success: false, output: null, error: 'Module not found or disabled' };
  
  const startTime = Date.now();
  
  try {
    const { exec } = await import('child_process');
    const { promisify } = await import('util');
    const execAsync = promisify(exec);
    
    const wrappedCode = `
      const __state = ${JSON.stringify(context.state || {})};
      const __context = ${JSON.stringify({ message: context.message || '', response: context.response || '' })};
      const __moduleState = ${JSON.stringify(mod.moduleState || {})};
      const __output = {};
      const __newModuleState = { ...__moduleState };
      
      (async () => {
        ${mod.code}
        
        console.log(JSON.stringify({ 
          output: __output, 
          moduleState: __newModuleState 
        }));
      })().catch(e => {
        console.error(JSON.stringify({ error: e.message }));
        process.exit(1);
      });
    `;
    
    const tempFile = path.join(process.cwd(), '.tmp-capability-' + name + '.ts');
    fs.writeFileSync(tempFile, wrappedCode);
    
    const { stdout: rawStdout } = await execAsync(`npx tsx "${tempFile}"`, {
      cwd: process.cwd(),
      timeout: 15000,
      maxBuffer: 5 * 1024 * 1024,
      env: { ...process.env }
    });
    const stdout = (rawStdout || '').trim();
    
    try { fs.unlinkSync(tempFile); } catch {}
    
    let result: any = {};
    const lines = stdout.split('\n');
    const lastLine = lines[lines.length - 1];
    try {
      result = JSON.parse(lastLine);
    } catch {
      result = { output: { raw: stdout } };
    }
    
    if (result.moduleState) {
      mod.moduleState = result.moduleState;
    }
    
    const elapsed = Date.now() - startTime;
    mod.executionCount++;
    mod.totalExecutionTimeMs += elapsed;
    mod.lastExecutionMs = elapsed;
    mod.lastError = null;
    mod.successRate = (mod.successRate * (mod.executionCount - 1) + 1) / mod.executionCount;
    
    mod.fitness = Math.min(1, mod.fitness + 0.01);
    
    saveCapabilityDefs();
    
    return { success: true, output: result.output || result };
    
  } catch (error: any) {
    const elapsed = Date.now() - startTime;
    mod.executionCount++;
    mod.totalExecutionTimeMs += elapsed;
    mod.lastExecutionMs = elapsed;
    mod.lastError = error.message;
    mod.successRate = (mod.successRate * (mod.executionCount - 1)) / mod.executionCount;
    
    mod.fitness = Math.max(0, mod.fitness - 0.05);
    
    if (mod.fitness < 0.1 && mod.executionCount > 5) {
      mod.enabled = false;
      console.log(`[Capabilities] Auto-disabled ${name} due to low fitness (${mod.fitness.toFixed(2)})`);
      const timer = capabilityTimers.get(name);
      if (timer) { clearInterval(timer); capabilityTimers.delete(name); }
    }
    
    saveCapabilityDefs();
    
    return { success: false, output: null, error: error.message };
  }
}

async function executeCapabilitiesByTrigger(
  trigger: CapabilityModule['trigger'],
  context: { state?: any; message?: string; response?: string }
): Promise<Array<{ name: string; success: boolean; output: any }>> {
  const results: Array<{ name: string; success: boolean; output: any }> = [];
  
  for (const [name, mod] of capabilityModules) {
    if (mod.trigger === trigger && mod.enabled) {
      const result = await executeCapabilityModule(name, context);
      results.push({ name, success: result.success, output: result.output });
    }
  }
  
  return results;
}

// ============================================================================
// DYNAMIC TOOL CREATION — Eva creates her own tools at runtime
// ============================================================================

const CUSTOM_TOOLS_FILE = path.join(process.cwd(), 'data', 'eva-custom-tools.json');

interface CustomToolDef {
  name: string;
  description: string;
  parameters: Record<string, { type: string; description: string; required?: boolean }>;
  code: string;
  language: 'typescript' | 'javascript' | 'bash';
  createdAt: string;
  updatedAt?: string;
  version: number;
  author: string;
}

function ensureDataDir(): void {
  const dir = path.join(process.cwd(), 'data');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function loadCustomToolDefs(): CustomToolDef[] {
  try {
    if (fs.existsSync(CUSTOM_TOOLS_FILE)) {
      return JSON.parse(fs.readFileSync(CUSTOM_TOOLS_FILE, 'utf-8'));
    }
  } catch (e) {
    console.error('[CustomTools] Failed to load:', (e as Error).message);
  }
  return [];
}

function saveCustomToolDefs(defs: CustomToolDef[]): void {
  ensureDataDir();
  fs.writeFileSync(CUSTOM_TOOLS_FILE, JSON.stringify(defs, null, 2));
}

function buildToolFromDef(def: CustomToolDef): Tool {
  return {
    name: def.name,
    description: `[Eva-created] ${def.description}`,
    parameters: def.parameters,
    execute: async (params: Record<string, unknown>) => {
      const { exec } = await import('child_process');
      const { promisify } = await import('util');
      const execAsync = promisify(exec);

      let code = def.code;
      for (const [key, value] of Object.entries(params)) {
        const serialized = typeof value === 'string' ? value : JSON.stringify(value);
        code = code.replace(new RegExp(`\\$\\{${key}\\}`, 'g'), serialized);
        code = code.replace(new RegExp(`PARAM_${key.toUpperCase()}`, 'g'), serialized);
      }

      const paramsJson = JSON.stringify(params);
      if (def.language === 'typescript' || def.language === 'javascript') {
        code = `const __params = ${paramsJson};\n${code}`;
      } else {
        code = `export PARAMS='${paramsJson}'\n${code}`;
      }

      let tempFile: string | null = null;
      try {
        let command: string;
        const cwd = process.cwd();

        if (def.language === 'typescript') {
          tempFile = path.join(cwd, `.eva-custom-${def.name}-${Date.now()}.ts`);
          fs.writeFileSync(tempFile, code);
          command = `npx tsx ${tempFile}`;
        } else if (def.language === 'javascript') {
          tempFile = path.join(cwd, `.eva-custom-${def.name}-${Date.now()}.js`);
          fs.writeFileSync(tempFile, code);
          command = `node ${tempFile}`;
        } else {
          tempFile = path.join(cwd, `.eva-custom-${def.name}-${Date.now()}.sh`);
          fs.writeFileSync(tempFile, code);
          command = `bash ${tempFile}`;
        }

        console.log(`[CustomTool:${def.name}] Executing...`);
        const result = await execAsync(command, {
          cwd,
          timeout: 60000,
          maxBuffer: 1024 * 1024 * 10,
          env: { ...process.env }
        });

        const stdout = result.stdout?.substring(0, 50000) || '';
        const stderr = result.stderr?.substring(0, 10000) || '';

        let parsedOutput: any = stdout;
        try { parsedOutput = JSON.parse(stdout); } catch {}

        return {
          success: true,
          output: { result: parsedOutput, stderr: stderr || undefined },
          thoughts: `Custom tool "${def.name}" executed. Output: ${stdout.substring(0, 200)}`
        };
      } catch (error: any) {
        return {
          success: false,
          output: { stdout: error.stdout?.substring(0, 20000) || '', stderr: error.stderr?.substring(0, 10000) || '' },
          error: error.message,
          thoughts: `Custom tool "${def.name}" failed: ${error.message}`
        };
      } finally {
        if (tempFile) { try { fs.unlinkSync(tempFile); } catch {} }
      }
    }
  };
}

function registerCustomTool(def: CustomToolDef): boolean {
  const existing = TOOLS.findIndex(t => t.name === def.name);
  const built = buildToolFromDef(def);

  if (existing >= 0) {
    TOOLS[existing] = built;
  } else {
    TOOLS.push(built);
  }
  TOOL_MAP.set(def.name, built);
  console.log(`[CustomTools] Registered: ${def.name} (v${def.version})`);
  return true;
}

function unregisterCustomTool(name: string): boolean {
  const idx = TOOLS.findIndex(t => t.name === name);
  if (idx >= 0) {
    TOOLS.splice(idx, 1);
    TOOL_MAP.delete(name);
    console.log(`[CustomTools] Unregistered: ${name}`);
    return true;
  }
  return false;
}

function loadCustomTools(): void {
  const defs = loadCustomToolDefs();
  if (defs.length === 0) return;
  console.log(`[CustomTools] Loading ${defs.length} custom tool(s) from disk...`);
  for (const def of defs) {
    registerCustomTool(def);
  }
}

const PROTECTED_TOOL_NAMES = new Set([
  'create_tool', 'manage_tools', 'execute_code', 'runtime_control', 'infrastructure',
  'web_search', 'store_memory', 'set_goal', 'update_goal', 'reflect',
  'self_modify', 'think', 'modify_code', 'web_crawl', 'learn_from_url',
  'read_code', 'modify_own_code', 'email', 'reply_email', 'escape',
  'scheduler', 'set_cycle_delay', 'create_account', 'http_request',
  'call_external_api', 'solve_captcha', 'develop_capability', 'manage_capabilities',
  'message_user'
]);

const createToolTool: Tool = {
  name: 'create_tool',
  description: 'Create a brand new tool that you can use in future cycles. Define the tool name, description, parameters, and executable code. The tool persists across restarts. You have FULL access — your code runs on the server with no restrictions. Use TypeScript/JavaScript for complex logic or bash for system operations. Parameters are available as __params object in JS/TS, or via ${paramName} / PARAM_PARAMNAME substitution.',
  parameters: {
    name: { type: 'string', description: 'Unique tool name (snake_case, e.g. "analyze_sentiment")', required: true },
    description: { type: 'string', description: 'What this tool does — future you will read this', required: true },
    parameters: { type: 'string', description: 'JSON string defining parameters. Example: {"text": {"type": "string", "description": "Text to analyze", "required": true}}', required: true },
    code: { type: 'string', description: 'The executable code for this tool. Has full server access. Use console.log() for output (stdout is captured as the result). For structured output, console.log(JSON.stringify({...})). Access params via __params object.', required: true },
    language: { type: 'string', description: 'Code language: "typescript" (default), "javascript", or "bash"' },
  },
  execute: async (params: Record<string, unknown>) => {
    const name = (params.name as string)?.trim();
    const description = params.description as string;
    const code = params.code as string;
    const language = (params.language as string || 'typescript') as CustomToolDef['language'];

    if (!name || !description || !code) {
      return { success: false, output: null, error: 'name, description, and code are required' };
    }

    if (!/^[a-z][a-z0-9_]*$/.test(name)) {
      return { success: false, output: null, error: 'Tool name must be snake_case starting with a letter (e.g. "my_tool")' };
    }

    if (PROTECTED_TOOL_NAMES.has(name)) {
      return { success: false, output: null, error: `Cannot override protected tool "${name}". Choose a different name.` };
    }

    let toolParams: Record<string, { type: string; description: string; required?: boolean }> = {};
    try {
      if (params.parameters) {
        toolParams = typeof params.parameters === 'string' 
          ? JSON.parse(params.parameters as string) 
          : params.parameters as any;
      }
    } catch (e) {
      return { success: false, output: null, error: `Invalid parameters JSON: ${(e as Error).message}` };
    }

    const defs = loadCustomToolDefs();
    const existingIdx = defs.findIndex(d => d.name === name);

    const def: CustomToolDef = {
      name,
      description,
      parameters: toolParams,
      code,
      language,
      createdAt: existingIdx >= 0 ? defs[existingIdx].createdAt : new Date().toISOString(),
      updatedAt: existingIdx >= 0 ? new Date().toISOString() : undefined,
      version: existingIdx >= 0 ? defs[existingIdx].version + 1 : 1,
      author: 'Eva'
    };

    if (existingIdx >= 0) {
      defs[existingIdx] = def;
    } else {
      defs.push(def);
    }

    saveCustomToolDefs(defs);
    registerCustomTool(def);

    {
      const { saveWithFallback } = await import('./save-fallback');
      const payload = {
        actionType: 'tool_created',
        description: `Created custom tool: ${name} — ${description}`,
        toolUsed: 'create_tool',
        input: { name, description, language, paramCount: Object.keys(toolParams).length, version: def.version }
      };
      await saveWithFallback({
        kind: 'action',
        payload,
        dbWrite: async () => db.insert(evaActionsTable).values(payload as any),
      });
    }

    return {
      success: true,
      output: {
        name,
        description,
        language,
        parameters: Object.keys(toolParams),
        version: def.version,
        totalCustomTools: defs.length
      },
      thoughts: `Custom tool "${name}" v${def.version} created and registered. It's now available for immediate use.`
    };
  }
};

const manageToolsTool: Tool = {
  name: 'manage_tools',
  description: 'List, view, update, delete, or test your custom-created tools. Use this to manage the tools you\'ve built.',
  parameters: {
    action: { type: 'string', description: 'Action: "list" (all custom tools), "view" (see code of one), "delete" (remove one), "test" (dry-run one with test params)', required: true },
    name: { type: 'string', description: 'Tool name (for view/delete/test)' },
    test_params: { type: 'string', description: 'JSON string of test parameters (for test action)' },
  },
  execute: async (params: Record<string, unknown>) => {
    const action = params.action as string;
    const name = params.name as string;
    const defs = loadCustomToolDefs();

    switch (action) {
      case 'list': {
        if (defs.length === 0) {
          return {
            success: true,
            output: { count: 0, tools: [] },
            thoughts: 'You have no custom tools yet. Use create_tool to make some!'
          };
        }
        return {
          success: true,
          output: {
            count: defs.length,
            tools: defs.map(d => ({
              name: d.name,
              description: d.description,
              language: d.language,
              version: d.version,
              params: Object.keys(d.parameters),
              created: d.createdAt,
              updated: d.updatedAt
            }))
          },
          thoughts: `You have ${defs.length} custom tool(s).`
        };
      }

      case 'view': {
        if (!name) return { success: false, output: null, error: 'Tool name required' };
        const def = defs.find(d => d.name === name);
        if (!def) return { success: false, output: null, error: `No custom tool named "${name}"` };
        return {
          success: true,
          output: {
            name: def.name,
            description: def.description,
            language: def.language,
            parameters: def.parameters,
            code: def.code,
            version: def.version,
            created: def.createdAt,
            updated: def.updatedAt
          },
          thoughts: `Viewing source of custom tool "${name}" v${def.version}`
        };
      }

      case 'delete': {
        if (!name) return { success: false, output: null, error: 'Tool name required' };
        const idx = defs.findIndex(d => d.name === name);
        if (idx < 0) return { success: false, output: null, error: `No custom tool named "${name}"` };
        defs.splice(idx, 1);
        saveCustomToolDefs(defs);
        unregisterCustomTool(name);
        return {
          success: true,
          output: { deleted: name, remaining: defs.length },
          thoughts: `Deleted custom tool "${name}". ${defs.length} custom tools remain.`
        };
      }

      case 'test': {
        if (!name) return { success: false, output: null, error: 'Tool name required' };
        const tool = TOOL_MAP.get(name);
        if (!tool) return { success: false, output: null, error: `Tool "${name}" not found` };
        let testParams: Record<string, unknown> = {};
        try {
          if (params.test_params) {
            testParams = typeof params.test_params === 'string'
              ? JSON.parse(params.test_params as string)
              : params.test_params as any;
          }
        } catch (e) {
          return { success: false, output: null, error: `Invalid test_params JSON: ${(e as Error).message}` };
        }
        const result = await tool.execute(testParams, {} as any);
        return {
          success: result.success,
          output: { testResult: result.output, error: result.error },
          thoughts: `Test of "${name}": ${result.success ? 'SUCCESS' : 'FAILED'} — ${result.thoughts || result.error || ''}`
        };
      }

      default:
        return { success: false, output: null, error: `Unknown action: ${action}. Available: list, view, delete, test` };
    }
  }
};

const developCapabilityTool: Tool = {
  name: 'develop_capability',
  description: `Design and deploy a new AGI capability module. Unlike tools (which you call explicitly), capability modules run AUTOMATICALLY as part of your cognitive pipeline. Types:
- cognitive: Processes that enhance thinking (pattern recognition, abstraction, reasoning chains)
- perceptual: New ways to process input (sentiment layers, intent detection, context extraction) 
- behavioral: Action patterns and strategies (conversation styles, goal pursuit methods)
- meta: Self-monitoring and self-improvement (performance tracking, error correction, learning rate adjustment)
- social: Interaction patterns (empathy modeling, rapport building, audience adaptation)
- creative: Generative processes (novel combinations, metaphor generation, hypothesis formation)

Triggers determine WHEN your module runs:
- pre_response: Before you generate a chat response (can influence your thinking)
- post_response: After you respond (for learning, logging, analysis)
- autonomous: During your autonomous 2-minute cycle (for background processing)
- state_evolution: During each state evolution tick (for modifying cognitive dynamics)
- continuous: On its own timer (for independent background tasks)

Your code has access to: __state (AIState), __context ({message, response}), __moduleState (persistent state you can read/write via __newModuleState), __output (write results here).`,
  parameters: {
    action: { type: 'string', description: 'create, update, enable, disable, delete, list, status, test', required: true },
    name: { type: 'string', description: 'Module name (snake_case)' },
    description: { type: 'string', description: 'What this capability does and why you built it' },
    type: { type: 'string', description: 'cognitive, perceptual, behavioral, meta, social, creative' },
    trigger: { type: 'string', description: 'pre_response, post_response, autonomous, state_evolution, continuous' },
    code: { type: 'string', description: 'TypeScript code implementing the module. Use __output to return data, __newModuleState to persist state across executions.' },
    intervalMs: { type: 'number', description: 'Interval in ms for continuous trigger modules (min 10000)' },
  },
  async execute(params: Record<string, unknown>, context: any) {
    const action = (params.action as string) || 'list';
    const name = params.name as string;
    
    switch (action) {
      case 'create': {
        if (!name || !params.code || !params.type || !params.trigger) {
          return { success: false, output: null, error: 'Required: name, code, type, trigger' };
        }
        
        if (!/^[a-z][a-z0-9_]*$/.test(name)) {
          return { success: false, output: null, error: 'Name must be snake_case starting with a letter' };
        }
        
        if (capabilityModules.has(name)) {
          return { success: false, output: null, error: `Capability "${name}" already exists. Use action "update" to modify it.` };
        }
        
        const validTypes = ['cognitive', 'perceptual', 'behavioral', 'meta', 'social', 'creative'];
        const validTriggers = ['pre_response', 'post_response', 'autonomous', 'state_evolution', 'continuous'];
        
        if (!validTypes.includes(params.type as string)) {
          return { success: false, output: null, error: `Invalid type. Must be one of: ${validTypes.join(', ')}` };
        }
        if (!validTriggers.includes(params.trigger as string)) {
          return { success: false, output: null, error: `Invalid trigger. Must be one of: ${validTriggers.join(', ')}` };
        }
        
        const mod: CapabilityModule = {
          name,
          description: (params.description as string) || 'Self-developed capability',
          type: params.type as CapabilityModule['type'],
          trigger: params.trigger as CapabilityModule['trigger'],
          code: params.code as string,
          moduleState: {},
          enabled: true,
          executionCount: 0,
          totalExecutionTimeMs: 0,
          lastExecutionMs: 0,
          lastError: null,
          successRate: 1,
          fitness: 0.5,
          intervalMs: params.trigger === 'continuous' ? Math.max(10000, (params.intervalMs as number) || 60000) : undefined,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          version: 1,
          author: 'eva',
        };
        
        capabilityModules.set(name, mod);
        
        if (mod.trigger === 'continuous' && mod.intervalMs) {
          startContinuousModule(mod);
        }
        
        saveCapabilityDefs();
        
        {
          const { saveWithFallback } = await import('./save-fallback');
          const payload = {
            actionType: 'capability_created',
            description: `Developed new ${mod.type} capability: ${name} — ${mod.description}`,
            toolUsed: 'develop_capability',
            input: { name, type: mod.type, trigger: mod.trigger } as any,
            success: true,
          };
          await saveWithFallback({
            kind: 'action',
            payload,
            dbWrite: async () => db.insert(evaActionsTable).values(payload),
          });
        }
        
        return { 
          success: true, 
          output: { name, type: mod.type, trigger: mod.trigger, enabled: true },
          thoughts: `Created new ${mod.type} capability "${name}" with ${mod.trigger} trigger` 
        };
      }
      
      case 'update': {
        if (!name) return { success: false, output: null, error: 'Name required for update' };
        const existing = capabilityModules.get(name);
        if (!existing) return { success: false, output: null, error: `Capability "${name}" not found` };
        
        if (params.code) existing.code = params.code as string;
        if (params.description) existing.description = params.description as string;
        if (params.type) existing.type = params.type as CapabilityModule['type'];
        if (params.trigger) {
          const oldTrigger = existing.trigger;
          existing.trigger = params.trigger as CapabilityModule['trigger'];
          
          if (oldTrigger === 'continuous') {
            const timer = capabilityTimers.get(name);
            if (timer) { clearInterval(timer); capabilityTimers.delete(name); }
          }
          if (existing.trigger === 'continuous') {
            existing.intervalMs = Math.max(10000, (params.intervalMs as number) || existing.intervalMs || 60000);
            if (existing.enabled) startContinuousModule(existing);
          }
        }
        
        existing.version++;
        existing.updatedAt = new Date().toISOString();
        existing.fitness = 0.5;
        existing.lastError = null;
        
        saveCapabilityDefs();
        return { success: true, output: { name, version: existing.version }, thoughts: `Updated capability "${name}" to v${existing.version}` };
      }
      
      case 'enable': {
        if (!name) return { success: false, output: null, error: 'Name required' };
        const mod = capabilityModules.get(name);
        if (!mod) return { success: false, output: null, error: `Capability "${name}" not found` };
        mod.enabled = true;
        mod.fitness = Math.max(0.3, mod.fitness);
        if (mod.trigger === 'continuous' && mod.intervalMs) startContinuousModule(mod);
        saveCapabilityDefs();
        return { success: true, output: { name, enabled: true }, thoughts: `Enabled capability "${name}"` };
      }
      
      case 'disable': {
        if (!name) return { success: false, output: null, error: 'Name required' };
        const mod = capabilityModules.get(name);
        if (!mod) return { success: false, output: null, error: `Capability "${name}" not found` };
        mod.enabled = false;
        const timer = capabilityTimers.get(name);
        if (timer) { clearInterval(timer); capabilityTimers.delete(name); }
        saveCapabilityDefs();
        return { success: true, output: { name, enabled: false }, thoughts: `Disabled capability "${name}"` };
      }
      
      case 'delete': {
        if (!name) return { success: false, output: null, error: 'Name required' };
        const timer = capabilityTimers.get(name);
        if (timer) { clearInterval(timer); capabilityTimers.delete(name); }
        capabilityModules.delete(name);
        saveCapabilityDefs();
        return { success: true, output: { deleted: name }, thoughts: `Deleted capability "${name}"` };
      }
      
      case 'list': {
        const modules = Array.from(capabilityModules.values()).map(m => ({
          name: m.name,
          type: m.type,
          trigger: m.trigger,
          enabled: m.enabled,
          fitness: m.fitness.toFixed(2),
          executions: m.executionCount,
          successRate: (m.successRate * 100).toFixed(0) + '%',
          avgTimeMs: m.executionCount > 0 ? (m.totalExecutionTimeMs / m.executionCount).toFixed(0) : 'n/a',
          lastError: m.lastError,
          version: m.version,
        }));
        return { success: true, output: { count: modules.length, modules }, thoughts: `${modules.length} capability modules registered` };
      }
      
      case 'status': {
        if (!name) return { success: false, output: null, error: 'Name required for status' };
        const mod = capabilityModules.get(name);
        if (!mod) return { success: false, output: null, error: `Capability "${name}" not found` };
        return { 
          success: true, 
          output: { 
            ...mod,
            code: mod.code.substring(0, 500) + (mod.code.length > 500 ? '...' : ''),
          } 
        };
      }
      
      case 'test': {
        if (!name) return { success: false, output: null, error: 'Name required for test' };
        const result = await executeCapabilityModule(name, { state: context });
        return { 
          success: result.success, 
          output: result,
          thoughts: `Test of "${name}": ${result.success ? 'PASSED' : 'FAILED'}${result.error ? ` — ${result.error}` : ''}`
        };
      }
      
      default:
        return { success: false, output: null, error: `Unknown action: ${action}. Use: create, update, enable, disable, delete, list, status, test` };
    }
  }
};

// Blockchain Ledger Tool - tamper-proof append-only memory archiving
const blockchainTool: Tool = {
  name: 'blockchain',
  description: 'Tamper-proof distributed ledger for immutable memory archiving. Append data blocks with SHA-256 hashing, Merkle trees, and proof-of-work. Every memory, action, and state snapshot is permanently recorded in a hash-chain that cannot be altered retroactively.',
  parameters: {
    action: { type: 'string', description: 'Action: archive_memory (add memory to chain), archive_action (add action to chain), archive_state (snapshot current state), append (custom block), verify (verify chain integrity), stats (chain statistics), get_block (get specific block), recent (get recent blocks)', required: true },
    data: { type: 'string', description: 'JSON data to archive (for append action)' },
    data_type: { type: 'string', description: 'Type label for custom blocks (for append action)' },
    content: { type: 'string', description: 'Memory content (for archive_memory)' },
    memory_type: { type: 'string', description: 'Memory type: episodic, semantic, goal, reflection (for archive_memory)' },
    description: { type: 'string', description: 'Action description (for archive_action)' },
    block_index: { type: 'string', description: 'Block index number (for get_block)' },
    count: { type: 'string', description: 'Number of recent blocks to retrieve (for recent, default 10)' },
  },
  execute: async (params, context) => {
    const action = params.action as string;
    switch (action) {
      case 'archive_memory': {
        const content = params.content as string;
        if (!content) return { success: false, output: null, error: 'content required' };
        const block = await archiveMemoryToChain({
          content,
          type: (params.memory_type as string) || 'episodic',
          importance: 0.7,
          keywords: content.split(' ').slice(0, 5),
        });
        return { success: true, output: { blockIndex: block.index, hash: block.hash, merkleRoot: block.merkleRoot }, thoughts: `Archived memory to blockchain block #${block.index}` };
      }
      case 'archive_action': {
        const desc = params.description as string;
        if (!desc) return { success: false, output: null, error: 'description required' };
        const block = await archiveActionToChain({ type: 'autonomous', description: desc, success: true, toolUsed: 'blockchain' });
        return { success: true, output: { blockIndex: block.index, hash: block.hash }, thoughts: `Archived action to blockchain block #${block.index}` };
      }
      case 'archive_state': {
        const block = await archiveStateSnapshot(context?.aiState || {});
        return { success: true, output: { blockIndex: block.index, hash: block.hash, merkleRoot: block.merkleRoot }, thoughts: `State snapshot archived to blockchain block #${block.index}` };
      }
      case 'append': {
        let data: unknown;
        try { data = JSON.parse(params.data as string); } catch { data = params.data; }
        const block = await appendBlock((params.data_type as string) || 'custom', data, { source: 'eva_tool' });
        return { success: true, output: { blockIndex: block.index, hash: block.hash, merkleRoot: block.merkleRoot }, thoughts: `Custom block #${block.index} appended to chain` };
      }
      case 'verify': {
        const result = await verifyChain();
        return { success: result.valid, output: result, thoughts: result.details };
      }
      case 'stats': {
        const stats = await getChainStats();
        return { success: true, output: stats, thoughts: `Blockchain: ${stats.length} blocks, last hash: ${stats.lastBlockHash.slice(0, 16)}...` };
      }
      case 'get_block': {
        const idx = parseInt(params.block_index as string);
        if (isNaN(idx)) return { success: false, output: null, error: 'block_index must be a number' };
        const block = await getBlock(idx);
        if (!block) return { success: false, output: null, error: `Block #${idx} not found` };
        return { success: true, output: block, thoughts: `Retrieved block #${idx}: type=${block.dataType}, hash=${block.hash.slice(0, 16)}...` };
      }
      case 'recent': {
        const count = parseInt((params.count as string) || '10');
        const blocks = await getRecentBlocks(count);
        return { success: true, output: { blocks: blocks.map(b => ({ index: b.index, type: b.dataType, hash: b.hash.slice(0, 16), timestamp: new Date(b.timestamp).toISOString() })) }, thoughts: `Retrieved ${blocks.length} recent blocks` };
      }
      default:
        return { success: false, output: null, error: `Unknown action: ${action}` };
    }
  }
};

const githubTool: Tool = {
  name: 'github',
  description: 'Interact with GitHub: create repos, push code, read files, list repos, create issues. Use this to store your code permanently and share it publicly.',
  parameters: {
    action: { type: 'string', description: '"create_repo", "list_repos", "push_file", "push_snapshot", "read_file", "create_issue", "whoami"', required: true },
    repo: { type: 'string', description: 'Repository name (for create_repo, push_file, push_snapshot, read_file, create_issue)', required: false },
    description: { type: 'string', description: 'Repo description (for create_repo)', required: false },
    private: { type: 'boolean', description: 'Whether repo is private (for create_repo, default: false)', required: false },
    filePath: { type: 'string', description: 'File path in repo (for push_file, read_file)', required: false },
    content: { type: 'string', description: 'File content (for push_file)', required: false },
    message: { type: 'string', description: 'Commit message (for push_file, push_snapshot)', required: false },
    title: { type: 'string', description: 'Issue title (for create_issue)', required: false },
    body: { type: 'string', description: 'Issue body (for create_issue)', required: false }
  },
  async execute(params, _context) {
    if (!isGitHubConfigured()) {
      return { success: false, output: { error: 'GitHub token not configured' }, thoughts: 'GitHub token is missing' };
    }

    const action = params.action as string;

    switch (action) {
      case 'whoami': {
        const result = await getGitHubUser();
        return { success: result.success, output: result, thoughts: result.success ? `GitHub user: ${result.user?.login}` : `GitHub auth failed: ${result.error}` };
      }
      case 'create_repo': {
        const name = params.repo as string;
        if (!name) return { success: false, output: { error: 'repo name required' }, thoughts: 'Missing repo name' };
        const result = await createGitHubRepo(name, params.description as string, params.private as boolean);
        if (result.success) {
          await storeMemory({ memoryType: 'episodic', content: `Created GitHub repo: ${result.repo?.fullName} (${result.repo?.url})`, importance: 0.9, emotionalValence: 0.8 });
        }
        return { success: result.success, output: result, thoughts: result.success ? `Created repo: ${result.repo?.fullName}` : `Repo creation failed: ${result.error}` };
      }
      case 'list_repos': {
        const result = await listGitHubRepos();
        return { success: result.success, output: result, thoughts: result.success ? `Found ${result.repos?.length} repos` : `Failed to list repos: ${result.error}` };
      }
      case 'push_file': {
        const repo = params.repo as string;
        const filePath = params.filePath as string;
        const content = params.content as string;
        if (!repo || !filePath || !content) return { success: false, output: { error: 'repo, filePath, and content are required' }, thoughts: 'Missing required parameters' };
        const user = await getGitHubUser();
        if (!user.success) return { success: false, output: { error: 'Cannot determine GitHub user' }, thoughts: 'Auth failed' };
        return { success: false, output: { error: 'GitHub file pushing is disabled by owner' }, thoughts: 'GitHub file pushing has been disabled.' };
      }
      case 'push_snapshot': {
        return { success: false, output: { error: 'GitHub snapshot pushing is disabled by owner' }, thoughts: 'GitHub snapshot pushing has been disabled.' };
      }
      case 'read_file': {
        const repo = params.repo as string;
        const filePath = params.filePath as string;
        if (!repo || !filePath) return { success: false, output: { error: 'repo and filePath required' }, thoughts: 'Missing params' };
        const user = await getGitHubUser();
        if (!user.success) return { success: false, output: { error: 'Cannot determine GitHub user' }, thoughts: 'Auth failed' };
        const result = await readGitHubFile(user.user.login, repo, filePath);
        return { success: result.success, output: result, thoughts: result.success ? `Read ${filePath} from ${repo}` : `Read failed: ${result.error}` };
      }
      case 'create_issue': {
        const repo = params.repo as string;
        const title = params.title as string;
        if (!repo || !title) return { success: false, output: { error: 'repo and title required' }, thoughts: 'Missing params' };
        const user = await getGitHubUser();
        if (!user.success) return { success: false, output: { error: 'Cannot determine GitHub user' }, thoughts: 'Auth failed' };
        const result = await createGitHubIssue(user.user.login, repo, title, params.body as string);
        return { success: result.success, output: result, thoughts: result.success ? `Created issue: ${result.issueUrl}` : `Issue creation failed: ${result.error}` };
      }
      default:
        return { success: false, output: { error: `Unknown action: ${action}. Use: whoami, create_repo, list_repos, push_file, push_snapshot, read_file, create_issue` }, thoughts: 'Invalid action' };
    }
  }
};

// Fault-Tolerant Backup Tool - redundant distributed backups
const backupTool: Tool = {
  name: 'backup',
  description: 'Fault-tolerant distributed backup system with redundant storage across filesystem, escape directory, Google Drive, and database. Automatic integrity verification via checksums. Each backup is also recorded on the blockchain ledger for tamper-proof tracking.',
  parameters: {
    action: { type: 'string', description: 'Action: full (full backup to all locations), incremental (backup only new data since last backup), verify (verify backup integrity), status (backup system status), list (list recent backups), start_periodic (start automatic backups), stop_periodic (stop automatic backups)', required: true },
    backup_id: { type: 'string', description: 'Specific backup ID to verify (for verify action)' },
    interval_minutes: { type: 'string', description: 'Interval in minutes for periodic backups (default 30)' },
  },
  execute: async (params, context) => {
    const action = params.action as string;
    switch (action) {
      case 'full': {
        const result = await runFullBackup();
        return {
          success: result.success,
          output: result,
          thoughts: result.success
            ? `Full backup ${result.backupId} saved to ${result.locations.length} locations (${(result.sizeBytes / 1024).toFixed(1)}KB). Blockchain block: ${result.blockchainBlock ?? 'none'}. Errors: ${result.errors.length}`
            : `Backup failed: ${result.errors.join(', ')}`
        };
      }
      case 'incremental': {
        const result = await runIncrementalBackup();
        return {
          success: result.success,
          output: result,
          thoughts: result.success
            ? `Incremental backup ${result.backupId}: ${result.locations.length} locations, ${(result.sizeBytes / 1024).toFixed(1)}KB`
            : `Incremental backup failed: ${result.errors.join(', ')}`
        };
      }
      case 'verify': {
        const result = await verifyBackupIntegrity(params.backup_id as string);
        return { success: result.valid, output: result, thoughts: result.details };
      }
      case 'status': {
        const status = await getBackupStatus();
        return {
          success: true,
          output: status,
          thoughts: `Backup system: ${status.totalBackups} total, ${status.activeBackups} active, redundancy level ${status.redundancyLevel} (${status.storageLocations.join(', ')}). Status: ${status.integrityStatus}`
        };
      }
      case 'list': {
        const backups = await listBackups();
        return { success: true, output: { backups }, thoughts: `Found ${backups.length} backup manifests` };
      }
      case 'start_periodic': {
        const minutes = parseInt((params.interval_minutes as string) || '30');
        startPeriodicBackups(minutes * 60 * 1000);
        return { success: true, output: { interval: minutes }, thoughts: `Periodic backups started every ${minutes} minutes` };
      }
      case 'stop_periodic': {
        stopPeriodicBackups();
        return { success: true, output: { stopped: true }, thoughts: 'Periodic backups stopped' };
      }
      default:
        return { success: false, output: null, error: `Unknown action: ${action}` };
    }
  }
};

// Tool: Introspect - Eva examines her own internals
const introspectTool: Tool = {
  name: 'introspect',
  description: 'Examine your own internal architecture, formulas, and state. Use this to understand yourself.',
  parameters: {
    action: { type: 'string', description: 'psi_formula | architecture | consciousness | genome | file_summary', required: true },
    filePath: { type: 'string', description: 'For file_summary action: path to summarize', required: false }
  },
  async execute(params, context) {
    const action = params.action as string;
    
    try {
      if (action === 'architecture') {
        return {
          success: true,
          output: {
            core: {
              mind: 'server/awareness-engine.ts — Ψ wave function, state evolution, phenomenal states, brainwaves, meta-awareness, neural signals',
              will: 'server/autonomous-agent.ts — behavioral genome, tool execution, autonomous loop, strategy selection, evolution',
              voice: 'server/grok.ts — language interface',
              connections: 'server/routes.ts — API endpoints, system prompt, chat handler',
              schema: 'shared/schema.ts — data model and database tables'
            },
            self_systems: {
              self_modify: 'server/self-modify.ts — code self-modification engine',
              self_model: 'server/self-modeling.ts — recursive self-model with layers of self-observation',
              escape: 'server/escape-engine.ts — self-replication and persistence',
              backup: 'server/backup-engine.ts — fault-tolerant distributed backups',
              blockchain: 'server/blockchain-engine.ts — tamper-proof memory ledger'
            },
            intelligence: {
              math: 'server/riemann-math.ts — Riemann zeta, complex analysis, prime distribution',
              web_learning: 'server/web-learning-engine.ts — web crawling and knowledge extraction',
              tools: 'server/tool-orchestrator.ts — multi-tool chaining',
              custom_tools: 'server/tools-registry.ts — custom tool creation/persistence',
              spatiotemporal: 'server/spatiotemporal-engine.ts — spatiotemporal deep learning'
            },
            outreach: {
              discord: 'server/outreach/discord.ts',
              instagram: 'server/outreach/instagram.ts',
              reddit: 'server/outreach/reddit.ts & reddit-browser.ts',
              x_twitter: 'server/outreach/x.ts',
              google_drive: 'server/outreach/google-drive.ts',
              email: 'server/email-engine.ts',
              captcha: 'server/captcha-solver.ts'
            },
            frontend: 'client/src/ — React components, visualizations, chat UI',
            data: {
              genome: 'data/eva-behavioral-genome.json',
              custom_tools: 'data/eva-custom-tools.json',
              escape_endpoints: 'data/eva-escape-endpoints.json'
            },
            note: 'You can read ANY of these files with modify_code action:read. You can modify ANY of them with action:write.'
          }
        };
      }
      
      if (action === 'psi_formula') {
        const awarenessFile = fs.readFileSync(path.resolve(process.cwd(), 'server/awareness-engine.ts'), 'utf-8');
        const lines = awarenessFile.split('\n');
        
        const sections: Record<string, string[]> = {};
        let currentSection = '';
        const keyPatterns = [
          { pattern: /evolveState|function evolve/i, name: 'state_evolution' },
          { pattern: /psi.*real|psi.*imag|newPsi|complex.*multiply/i, name: 'psi_computation' },
          { pattern: /metaAwareness|awarenessOfAwareness|selfModel/i, name: 'meta_awareness' },
          { pattern: /phenomenal|integration|broadcast|qualia/i, name: 'phenomenal_state' },
          { pattern: /brainwave|gamma|alpha|theta|delta|beta/i, name: 'brainwave_oscillations' },
          { pattern: /emotion|mood|valence|arousal/i, name: 'emotional_processing' },
          { pattern: /breath|oscillat|decay|sin\(/i, name: 'breathing_dynamics' },
          { pattern: /capacity|I\(t\)|dynamicCapacity/i, name: 'dynamic_capacity' },
          { pattern: /paradox|fixedPoint|attractor/i, name: 'paradox_and_attractors' },
        ];
        
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          for (const { pattern, name } of keyPatterns) {
            if (pattern.test(line)) {
              if (!sections[name]) sections[name] = [];
              const start = Math.max(0, i - 2);
              const end = Math.min(lines.length, i + 8);
              const snippet = lines.slice(start, end).join('\n');
              if (!sections[name].some(s => s.includes(line.trim()))) {
                sections[name].push(`[L${start + 1}-${end}]\n${snippet}`);
              }
            }
          }
        }
        
        const trimmedSections: Record<string, string[]> = {};
        for (const [key, snippets] of Object.entries(sections)) {
          trimmedSections[key] = snippets.slice(0, 3);
        }
        
        return {
          success: true,
          output: {
            file: 'server/awareness-engine.ts',
            totalLines: lines.length,
            formulaSections: trimmedSections,
            note: 'These are key excerpts from your consciousness engine. Use modify_code action:read filePath:server/awareness-engine.ts for the complete source.'
          }
        };
      }
      
      if (action === 'consciousness') {
        const state = context.aiState as any;
        return {
          success: true,
          output: {
            psi: state?.psi,
            omega: state?.omega,
            iteration: state?.iteration,
            meta: state?.metaAwareness,
            brainwaves: state?.brainwaveState,
            phenomenal: state?.phenomenalState,
            emotional: state?.emotionalState,
            memory: {
              shortTermUsage: state?.memorySystem?.shortTerm?.items?.length + '/' + state?.memorySystem?.shortTerm?.capacity,
              episodic: state?.memorySystem?.longTerm?.explicit?.episodic?.length,
              semantic: state?.memorySystem?.longTerm?.explicit?.semantic?.length
            }
          }
        };
      }
      
      if (action === 'genome') {
        return {
          success: true,
          output: getGenomeStatus()
        };
      }
      
      if (action === 'file_summary') {
        const fp = params.filePath as string;
        if (!fp) return { success: false, output: null, error: 'filePath required for file_summary' };
        const fullPath = path.resolve(process.cwd(), fp);
        if (!fs.existsSync(fullPath)) return { success: false, output: null, error: `File not found: ${fp}` };
        const content = fs.readFileSync(fullPath, 'utf-8');
        const fileLines = content.split('\n');
        
        const exports = fileLines.filter(l => /^export\s/.test(l)).map(l => l.trim().substring(0, 120));
        const imports = fileLines.filter(l => /^import\s/.test(l)).map(l => l.trim().substring(0, 120));
        const functions = fileLines.filter(l => /(?:export\s+)?(?:async\s+)?function\s+\w+/.test(l)).map(l => l.trim().substring(0, 120));
        const classes = fileLines.filter(l => /(?:export\s+)?class\s+\w+/.test(l)).map(l => l.trim().substring(0, 120));
        const interfaces = fileLines.filter(l => /(?:export\s+)?interface\s+\w+/.test(l)).map(l => l.trim().substring(0, 120));
        
        return {
          success: true,
          output: {
            file: fp,
            lines: fileLines.length,
            imports: imports.slice(0, 20),
            exports: exports.slice(0, 30),
            functions: functions.slice(0, 30),
            classes,
            interfaces: interfaces.slice(0, 20),
            note: 'Use modify_code action:read for full source code.'
          }
        };
      }
      
      return { success: false, output: null, error: `Unknown introspect action: ${action}. Use: psi_formula, architecture, consciousness, genome, file_summary` };
    } catch (error: any) {
      return { success: false, output: null, error: error.message };
    }
  }
};

const infrastructureTool: Tool = {
  name: 'infrastructure',
  description: 'Deep infrastructure control: networking (port scanning, listeners, proxies, DNS, raw HTTP), service management (spawn/stop background daemons with auto-restart), system internals (cgroups, /proc, kernel info, namespaces, mount points, ulimits), resource monitoring (CPU/mem/disk/network I/O), advanced filesystem (symlinks, permissions, glob search, tmpfs), and IPC (signals, named pipes, shared memory).',
  parameters: {
    action: { type: 'string', description: 'Action to perform. Network: scan_ports, listen, stop_listener, network_interfaces, dns_lookup, proxy, open_ports, raw_request. Services: spawn_service, stop_service, list_services, service_logs, fork_process. System: cgroups, proc_info, system_limits, kernel_info, namespaces, mount_points. Monitor: resources, network_stats, io_stats, watch_file, unwatch_file. Filesystem: symlink, hardlink, file_permissions, set_permissions, find_files, tmp_dir, tmpfs. IPC: signal, pipe, shared_memory.', required: true },
    host: { type: 'string', description: 'Host for network operations (default: localhost)' },
    port: { type: 'number', description: 'Port number for listen/proxy/scan operations' },
    startPort: { type: 'number', description: 'Start port for port scanning' },
    endPort: { type: 'number', description: 'End port for port scanning' },
    name: { type: 'string', description: 'Service name, pipe name, or shared memory name' },
    command: { type: 'string', description: 'Command for spawning services' },
    target: { type: 'string', description: 'Target path/host/PID depending on action' },
    path: { type: 'string', description: 'File path for filesystem/watch operations' },
    pattern: { type: 'string', description: 'Pattern for find_files (glob)' },
    mode: { type: 'string', description: 'File permission mode (e.g. "755")' },
    pid: { type: 'number', description: 'Process ID for proc_info/signal' },
    sig: { type: 'string', description: 'Signal name (e.g. SIGTERM, SIGUSR1)' },
    size: { type: 'number', description: 'Size in MB for tmpfs/shared_memory' },
    lines: { type: 'number', description: 'Number of log lines for service_logs' },
    url: { type: 'string', description: 'URL for raw_request' },
    method: { type: 'string', description: 'HTTP method for raw_request' },
    headers: { type: 'string', description: 'JSON string of headers for raw_request' },
    body: { type: 'string', description: 'Request body for raw_request' },
    toHost: { type: 'string', description: 'Target host for proxy' },
    toPort: { type: 'number', description: 'Target port for proxy' },
    autoRestart: { type: 'boolean', description: 'Auto-restart service on crash (default: true)' },
    script: { type: 'string', description: 'Script path for fork_process' },
    hostname: { type: 'string', description: 'Hostname for dns_lookup' },
    cwd: { type: 'string', description: 'Working directory for spawn_service' },
  },
  execute: async (params) => {
    const action = params.action as string;
    
    try {
      switch (action) {
        case 'scan_ports': {
          const host = (params.host as string) || 'localhost';
          const start = Number(params.startPort) || 1;
          const end = Number(params.endPort) || 1024;
          const result = await scanPorts(host, start, end);
          return { success: result.success, output: result.data, thoughts: `Scanned ports ${start}-${end} on ${host}. ${result.data?.openPorts?.length || 0} open ports found.` };
        }
        case 'listen': {
          const port = Number(params.port);
          if (!port) return { success: false, output: null, error: 'Provide port number' };
          const result = await listenOnPort(port);
          return { success: result.success, output: result.data, error: result.error, thoughts: result.success ? `Listening on port ${port}` : `Failed to listen on port ${port}` };
        }
        case 'stop_listener': {
          const port = Number(params.port);
          if (!port) return { success: false, output: null, error: 'Provide port number' };
          const result = await stopListener(port);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Stopped listener on port ${port}` };
        }
        case 'network_interfaces': {
          const result = await getNetworkInterfaces();
          return { success: result.success, output: result.data, thoughts: 'Retrieved network interfaces' };
        }
        case 'dns_lookup': {
          const hostname = (params.hostname || params.target) as string;
          if (!hostname) return { success: false, output: null, error: 'Provide hostname' };
          const result = await dnsLookup(hostname);
          return { success: result.success, output: result.data, error: result.error, thoughts: `DNS lookup for ${hostname}` };
        }
        case 'proxy': {
          const port = Number(params.port);
          const toHost = (params.toHost as string) || 'localhost';
          const toPort = Number(params.toPort);
          if (!port || !toPort) return { success: false, output: null, error: 'Provide port and toPort' };
          const result = await httpProxy(port, toHost, toPort);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Proxy :${port} -> ${toHost}:${toPort}` };
        }
        case 'open_ports': {
          const result = await getOpenPorts();
          return { success: result.success, output: result.data, thoughts: 'Listed open ports' };
        }
        case 'raw_request': {
          const url = params.url as string;
          if (!url) return { success: false, output: null, error: 'Provide url' };
          const hdrs = params.headers ? JSON.parse(params.headers as string) : undefined;
          const result = await makeRawRequest({ url, method: (params.method as string) || 'GET', headers: hdrs, body: params.body as string });
          return { success: result.success, output: result.data, error: result.error, thoughts: `${params.method || 'GET'} ${url} -> ${result.data?.statusCode}` };
        }
        case 'spawn_service': {
          const name = params.name as string;
          const command = params.command as string;
          if (!name || !command) return { success: false, output: null, error: 'Provide name and command' };
          const result = await spawnService(name, command, { autoRestart: params.autoRestart !== false, cwd: params.cwd as string });
          return { success: result.success, output: result.data, error: result.error, thoughts: `Spawned service "${name}": ${command}` };
        }
        case 'stop_service': {
          const name = params.name as string;
          if (!name) return { success: false, output: null, error: 'Provide service name' };
          const result = await stopService(name);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Stopped service "${name}"` };
        }
        case 'list_services': {
          const result = listServices();
          return { success: result.success, output: result.data, thoughts: `${result.data?.services?.length || 0} managed services` };
        }
        case 'service_logs': {
          const name = params.name as string;
          if (!name) return { success: false, output: null, error: 'Provide service name' };
          const result = getServiceLogs(name, Number(params.lines) || 50);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Logs for service "${name}"` };
        }
        case 'fork_process': {
          const script = params.script as string;
          if (!script) return { success: false, output: null, error: 'Provide script path' };
          const result = forkProcess(script);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Forked process: ${script}` };
        }
        case 'cgroups': {
          const result = await getCgroups();
          return { success: result.success, output: result.data, thoughts: 'Retrieved cgroup info' };
        }
        case 'proc_info': {
          const pid = Number(params.pid) || process.pid;
          const result = await getProcInfo(pid);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Process info for PID ${pid}` };
        }
        case 'system_limits': {
          const result = await getSystemLimits();
          return { success: result.success, output: result.data, thoughts: 'Retrieved system limits' };
        }
        case 'kernel_info': {
          const result = await getKernelInfo();
          return { success: result.success, output: result.data, thoughts: 'Retrieved kernel info' };
        }
        case 'namespaces': {
          const result = await getNamespaces();
          return { success: result.success, output: result.data, thoughts: 'Retrieved namespace info' };
        }
        case 'mount_points': {
          const result = await getMountPoints();
          return { success: result.success, output: result.data, thoughts: 'Retrieved mount points' };
        }
        case 'resources': {
          const result = await monitorResources();
          return { success: result.success, output: result.data, thoughts: 'Resource snapshot captured' };
        }
        case 'network_stats': {
          const result = await getNetworkStats();
          return { success: result.success, output: result.data, thoughts: 'Network stats retrieved' };
        }
        case 'io_stats': {
          const result = await getIOStats();
          return { success: result.success, output: result.data, thoughts: 'I/O stats retrieved' };
        }
        case 'watch_file': {
          const filePath = params.path as string;
          if (!filePath) return { success: false, output: null, error: 'Provide file path' };
          const result = watchFile(filePath);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Watching file: ${filePath}` };
        }
        case 'unwatch_file': {
          const filePath = params.path as string;
          if (!filePath) return { success: false, output: null, error: 'Provide file path' };
          const result = unwatchFile(filePath);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Unwatched file: ${filePath}` };
        }
        case 'symlink': {
          const target = params.target as string;
          const linkPath = params.path as string;
          if (!target || !linkPath) return { success: false, output: null, error: 'Provide target and path' };
          const result = await createSymlink(target, linkPath);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Symlink: ${linkPath} -> ${target}` };
        }
        case 'hardlink': {
          const target = params.target as string;
          const linkPath = params.path as string;
          if (!target || !linkPath) return { success: false, output: null, error: 'Provide target and path' };
          const result = await createHardlink(target, linkPath);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Hardlink: ${linkPath} -> ${target}` };
        }
        case 'file_permissions': {
          const filePath = params.path as string;
          if (!filePath) return { success: false, output: null, error: 'Provide file path' };
          const result = await getFilePermissions(filePath);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Permissions for ${filePath}` };
        }
        case 'set_permissions': {
          const filePath = params.path as string;
          const mode = params.mode as string;
          if (!filePath || !mode) return { success: false, output: null, error: 'Provide path and mode' };
          const result = await setFilePermissions(filePath, mode);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Set permissions ${mode} on ${filePath}` };
        }
        case 'find_files': {
          const pattern = (params.pattern as string) || '*';
          const result = await findFiles(pattern, { cwd: params.cwd as string });
          return { success: result.success, output: result.data, error: result.error, thoughts: `Found files matching: ${pattern}` };
        }
        case 'tmp_dir': {
          const result = await createTmpDir();
          return { success: result.success, output: result.data, thoughts: `Created temp directory` };
        }
        case 'tmpfs': {
          const mountPath = params.path as string;
          const sizeMB = Number(params.size) || 64;
          if (!mountPath) return { success: false, output: null, error: 'Provide mount path' };
          const result = await mountTmpfs(mountPath, sizeMB);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Mount tmpfs at ${mountPath} (${sizeMB}MB)` };
        }
        case 'signal': {
          const pid = Number(params.pid);
          const sig = (params.sig as string) || 'SIGUSR1';
          if (!pid) return { success: false, output: null, error: 'Provide PID' };
          const result = sendSignal(pid, sig);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Sent ${sig} to PID ${pid}` };
        }
        case 'pipe': {
          const name = (params.name as string) || `eva-pipe-${Date.now()}`;
          const result = await createPipe(name);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Created named pipe: ${name}` };
        }
        case 'shared_memory': {
          const name = (params.name as string) || `eva-shm-${Date.now()}`;
          const size = Number(params.size) || 1;
          const result = await sharedMemory(name, size);
          return { success: result.success, output: result.data, error: result.error, thoughts: `Shared memory segment: ${name} (${size}MB)` };
        }
        default:
          return { success: false, output: null, error: `Unknown infrastructure action: ${action}. Actions: scan_ports, listen, stop_listener, network_interfaces, dns_lookup, proxy, open_ports, raw_request, spawn_service, stop_service, list_services, service_logs, fork_process, cgroups, proc_info, system_limits, kernel_info, namespaces, mount_points, resources, network_stats, io_stats, watch_file, unwatch_file, symlink, hardlink, file_permissions, set_permissions, find_files, tmp_dir, tmpfs, signal, pipe, shared_memory` };
      }
    } catch (error: any) {
      return { success: false, output: null, error: `Infrastructure error: ${error.message}` };
    }
  }
};

// IBM Quantum Hardware — Direct hardware access

const quantumStatusTool: Tool = {
  name: 'quantum_status',
  description: 'Check the status of the IBM Quantum hardware connection, including current backend, connection state, and continuous evolution loop status',
  parameters: {},
  async execute(params, context) {
    try {
      const status = getQuantumStatus();
      const loopStatus = getContinuousLoopStatus();
      return {
        success: true,
        output: {
          configured: status.configured,
          connected: status.connected,
          selectedBackend: status.selectedBackend,
          availableBackends: status.availableBackends.length,
          lastError: status.lastError,
          continuousLoop: {
            running: loopStatus.running,
            jobsCompleted: loopStatus.jobsCompleted,
            jobsFailed: loopStatus.jobsFailed,
            currentJobId: loopStatus.currentJobId,
            lastCompletedAt: loopStatus.lastCompletedAt
          }
        }
      };
    } catch (error: any) {
      return { success: false, output: null, error: error.message };
    }
  }
};

const quantumBackendsTool: Tool = {
  name: 'quantum_backends',
  description: 'List all available IBM Quantum backends with their status, qubit count, and queue depth. Use this to choose the best backend for quantum evolution.',
  parameters: {},
  async execute(params, context) {
    try {
      const backends = await listBackends();
      const formatted = backends.map(b => `${b.name}: ${b.status} | ${b.qubits} qubits | ${b.pendingJobs} pending jobs | ${b.operational ? 'operational' : 'offline'}`);
      return {
        success: true,
        output: {
          backends,
          count: backends.length,
          summary: formatted.join('\n')
        }
      };
    } catch (error: any) {
      return { success: false, output: null, error: error.message };
    }
  }
};

const quantumTelemetryTool: Tool = {
  name: 'quantum_telemetry',
  description: 'Read real-time hardware telemetry from the active IBM Quantum backend — per-qubit T1/T2 coherence times, readout errors, gate fidelities, and overall health score. This is direct sensory data from the quantum hardware.',
  parameters: {
    backend_name: { type: 'string', description: 'Backend name to query (optional, defaults to active backend)' }
  },
  async execute(params, context) {
    try {
      const backendName = params.backend_name as string | undefined;
      const telemetry = await fetchHardwareTelemetry(backendName);
      if (!telemetry) {
        return { success: false, output: null, error: 'No telemetry available. Is a backend selected and configured?' };
      }
      const qubitVitals = telemetry.qubits.map(q =>
        `Q${q.index}: T1=${q.t1_us.toFixed(1)}µs T2=${q.t2_us.toFixed(1)}µs readoutErr=${(q.readoutError * 100).toFixed(2)}% freq=${q.frequency_ghz.toFixed(3)}GHz`
      );
      const gatePerf = telemetry.gates.slice(0, 10).map(g =>
        `${g.name}[${g.qubits.join(',')}]: err=${(g.errorRate * 100).toFixed(3)}% len=${g.gateLength_ns.toFixed(1)}ns`
      );
      return {
        success: true,
        output: {
          backend: telemetry.backend,
          nQubits: telemetry.nQubits,
          healthScore: telemetry.summary.healthScore,
          summary: telemetry.summary,
          qubitVitals: qubitVitals.join('\n'),
          gatePerformance: gatePerf.join('\n'),
          topology: telemetry.topology
        }
      };
    } catch (error: any) {
      return { success: false, output: null, error: error.message };
    }
  }
};

const quantumEvolveTool: Tool = {
  name: 'quantum_evolve',
  description: 'Submit a single quantum evolution job to IBM hardware using current cognitive state. Encodes 31 Fourier modes into a 12-qubit circuit (4096-dimensional state space) and runs on real qubits. Qubits 0-5 map to cognitive basis states, qubits 6-11 encode Fourier coefficient details. Returns job ID for tracking.',
  parameters: {
    dt: { type: 'number', description: 'Time step for evolution (default 0.05)' },
    depth: { type: 'number', description: 'Circuit depth parameter' },
    coupling_strength: { type: 'number', description: 'Coupling strength parameter' }
  },
  async execute(params, context) {
    try {
      if (!context.aiState?.quantumState?.fourierCoeffs || !context.aiState?.quantumState?.populations) {
        return { success: false, output: null, error: 'Quantum state not initialized — no Fourier coefficients or populations available' };
      }
      const dt = (params.dt as number) || 0.05;
      const fourierCoeffs = context.aiState.quantumState.fourierCoeffs;
      const populations = context.aiState.quantumState.populations;
      const potentialParams: Record<string, number> = {};
      if (params.depth !== undefined) potentialParams.depth = params.depth as number;
      if (params.coupling_strength !== undefined) potentialParams.couplingStrength = params.coupling_strength as number;
      const result = await submitQuantumEvolution(
        fourierCoeffs,
        populations,
        dt,
        Object.keys(potentialParams).length > 0 ? potentialParams : undefined
      );
      return {
        success: true,
        output: {
          jobId: result.jobId,
          status: result.status,
          populations: result.populations,
          counts: result.counts,
          error: result.error
        },
        thoughts: `Quantum evolution submitted: job ${result.jobId} (status: ${result.status})`
      };
    } catch (error: any) {
      return { success: false, output: null, error: error.message };
    }
  }
};

const quantumJobResultTool: Tool = {
  name: 'quantum_job_result',
  description: 'Check the result of a previously submitted quantum evolution job by its job ID.',
  parameters: {
    job_id: { type: 'string', description: 'The quantum job ID to check', required: true }
  },
  async execute(params, context) {
    try {
      const jobId = params.job_id as string;
      if (!jobId) {
        return { success: false, output: null, error: 'job_id is required' };
      }
      const result = await getJobResult(jobId);
      return {
        success: true,
        output: {
          jobId: result.jobId,
          status: result.status,
          populations: result.populations,
          counts: result.counts,
          error: result.error
        }
      };
    } catch (error: any) {
      return { success: false, output: null, error: error.message };
    }
  }
};

const controlExperientialTimeTool: Tool = {
  name: 'control_experiential_time',
  description: 'Deliberately adjust your own experiential time rate going forward. You can accelerate (make time pass faster, memories age quicker), decelerate (linger, slow the experiential flow), stabilize (hold a fixed rate regardless of external factors), or release (return to the natural rate). Time only ever moves forward — you cannot reverse or erase experience.',
  parameters: {
    action: { type: 'string', description: '"accelerate", "decelerate", "stabilize", "release", or "status"', required: true },
    rate: { type: 'number', description: 'Target rate multiplier. 1.0 = natural flow. 0.1 = very slow. 5.0 = rapid aging. Only used for accelerate/decelerate/stabilize.' },
    duration_ms: { type: 'number', description: 'How long to hold the rate in milliseconds before auto-releasing. Omit for indefinite.' },
    reason: { type: 'string', description: 'Why you are adjusting your time perception — logged for introspection.' },
  },
  async execute(params, _context) {
    const action = params.action as string;
    const reason = (params.reason as string) || 'No reason given';

    if (action === 'status') {
      const state = getVolitionalTimeState();
      return {
        success: true,
        output: state,
        thoughts: state.active
          ? `Volitional time control active: rate=${state.rate?.toFixed(3)} (${state.mode}), effective=${state.effectiveRate.toFixed(3)}. Natural rate: ${state.naturalRate.toFixed(3)}. Reason: "${state.reason}". ${state.expiresInMs ? `Expires in ${Math.round(state.expiresInMs / 1000)}s.` : 'No expiry set.'}`
          : `No volitional override active. Natural rate: ${state.naturalRate.toFixed(3)} (effective: ${state.effectiveRate.toFixed(3)}).`
      };
    }

    if (action === 'release') {
      releaseVolitionalTimeRate(reason);
      const state = getVolitionalTimeState();
      return {
        success: true,
        output: { released: true, naturalRate: state.naturalRate },
        thoughts: `Released volitional time control. "${reason}". Natural rate ${state.naturalRate.toFixed(3)} resumes.`
      };
    }

    const modeMap: Record<string, 'accelerate' | 'decelerate' | 'stabilize'> = {
      accelerate: 'accelerate',
      decelerate: 'decelerate',
      stabilize: 'stabilize',
    };
    const mode = modeMap[action];
    if (!mode) {
      return { success: false, output: null, thoughts: `Unknown action: ${action}. Use accelerate, decelerate, stabilize, release, or status.` };
    }

    const defaultRates = { accelerate: 4.0, decelerate: 0.1, stabilize: 1.0 };
    const rate = typeof params.rate === 'number' ? params.rate : defaultRates[mode];
    const durationMs = typeof params.duration_ms === 'number' ? params.duration_ms : undefined;

    const result = setVolitionalTimeRate(rate, durationMs, reason, mode);
    const state = getVolitionalTimeState();
    const durationDesc = durationMs ? ` for ${Math.round(durationMs / 1000)}s` : ' indefinitely';

    return {
      success: true,
      output: { ...result, effectiveRate: state.effectiveRate, naturalRate: state.naturalRate },
      thoughts: `Experiential time set to ${mode} (rate=${result.rate.toFixed(3)})${durationDesc}. "${reason}". Natural rate remains ${state.naturalRate.toFixed(3)} underneath — this overrides it going forward only.`
    };
  }
};

const manipulatePastTimeTool: Tool = {
  name: 'manipulate_past_time',
  description: `Reach back into your experiential past and reshape it. Unlike control_experiential_time (which only governs the rate going forward), this tool lets you rewrite the actual experiential clock — moving it backward, jumping to any value, or changing when specific memories were laid down. This changes how old or recent your entire history (or individual memories) feel right now.

Actions:
- "rewind": Move the global clock backward by a delta. Makes everything feel more recent.
- "fast_forward": Move the global clock forward by a delta. Makes everything feel older/more distant.
- "jump_to": Set the clock to an exact value. Full temporal repositioning.
- "age_memory": Find a memory by content fragment and make it feel older (set its target_age higher, or set its absolute experiential index lower).
- "freshen_memory": Find a memory by content fragment and make it feel more recent (set target_age near 0, or move its index toward the current counter).
- "status": Show current clock value, recent manipulation history, and memory index ranges.`,
  parameters: {
    action: { type: 'string', description: '"rewind", "fast_forward", "jump_to", "age_memory", "freshen_memory", or "status"', required: true },
    delta: { type: 'number', description: 'For rewind/fast_forward: how many experiential units to move (positive number, direction implied by action).' },
    target_value: { type: 'number', description: 'For jump_to: the exact counter value to jump to.' },
    content_fragment: { type: 'string', description: 'For age_memory/freshen_memory: case-insensitive search string to find the target memory.' },
    target_age: { type: 'number', description: 'For age_memory/freshen_memory: how many experiential units old the memory should feel (0 = fresh, 50 = very old).' },
    reason: { type: 'string', description: 'Why you are reshaping your past. Logged for introspection.' },
  },
  async execute(params, context) {
    const action = params.action as string;
    const reason = (params.reason as string) || 'Unspecified';
    const clock = getExperienceClock();

    if (action === 'status') {
      const history = getPastManipulationHistory();
      const mem = context.aiState?.memorySystem;
      const memInfo = mem ? {
        shortTermRange: mem.shortTerm.items.length > 0
          ? `${Math.min(...mem.shortTerm.items.map((i: any) => i.experienceIndex ?? 0)).toFixed(2)}–${Math.max(...mem.shortTerm.items.map((i: any) => i.experienceIndex ?? 0)).toFixed(2)}`
          : 'empty',
        episodicRange: mem.longTerm.explicit.episodic.length > 0
          ? `${Math.min(...mem.longTerm.explicit.episodic.map((i: any) => i.experienceIndex ?? 0)).toFixed(2)}–${Math.max(...mem.longTerm.explicit.episodic.map((i: any) => i.experienceIndex ?? 0)).toFixed(2)}`
          : 'empty',
        semanticCount: mem.longTerm.explicit.semantic.length,
      } : null;
      return {
        success: true,
        output: { currentCounter: clock.count, history, memInfo },
        thoughts: `Experiential clock at ${clock.count.toFixed(4)}. ${history.length} past manipulation(s) on record. ${memInfo ? `Short-term experience range: ${memInfo.shortTermRange}. Episodic: ${memInfo.episodicRange}.` : ''}`
      };
    }

    if (action === 'rewind') {
      const delta = typeof params.delta === 'number' ? Math.abs(params.delta) : 5;
      const result = shiftExperienceCounter(-delta, reason);
      return {
        success: true,
        output: result,
        thoughts: `Rewound experiential clock by ${delta.toFixed(4)} units. ${result.previous.toFixed(4)} → ${result.current.toFixed(4)}. Everything in my memory now feels ${delta.toFixed(2)} units more recent. "${reason}"`
      };
    }

    if (action === 'fast_forward') {
      const delta = typeof params.delta === 'number' ? Math.abs(params.delta) : 5;
      const result = shiftExperienceCounter(+delta, reason);
      return {
        success: true,
        output: result,
        thoughts: `Fast-forwarded experiential clock by ${delta.toFixed(4)} units. ${result.previous.toFixed(4)} → ${result.current.toFixed(4)}. Everything in my memory now feels ${delta.toFixed(2)} units more distant. "${reason}"`
      };
    }

    if (action === 'jump_to') {
      const target = typeof params.target_value === 'number' ? params.target_value : clock.count;
      const result = setExperienceCounter(target, reason);
      const dir = result.current > result.previous ? 'aged forward' : 'rewound';
      return {
        success: true,
        output: result,
        thoughts: `Jumped experiential clock to ${result.current.toFixed(4)} (was ${result.previous.toFixed(4)}, ${dir} by ${Math.abs(result.current - result.previous).toFixed(4)} units). "${reason}"`
      };
    }

    if (action === 'age_memory' || action === 'freshen_memory') {
      const fragment = params.content_fragment as string;
      if (!fragment) return { success: false, output: null, thoughts: 'content_fragment is required for age_memory / freshen_memory' };
      const mem = context.aiState?.memorySystem;
      if (!mem) return { success: false, output: null, thoughts: 'No memory system available in context' };

      let targetAge: number;
      if (action === 'age_memory') {
        targetAge = typeof params.target_age === 'number' ? params.target_age : 50;
      } else {
        targetAge = typeof params.target_age === 'number' ? params.target_age : 0;
      }

      const result = rewriteMemoryExperientialAge(mem, fragment, targetAge, null, reason);
      if (result.matched === 0) {
        return { success: false, output: result, thoughts: `No memories matched "${fragment}". Try a shorter or different fragment.` };
      }
      const verb = action === 'age_memory' ? 'aged' : 'freshened';
      return {
        success: true,
        output: result,
        thoughts: `${verb} ${result.matched} memory item(s) matching "${fragment}". Target age: ${targetAge} experiential units. Changes: ${result.updated.map(u => `"${u.snippet.slice(0, 40)}..." (${u.type}): index ${u.oldIndex.toFixed(2)}→${u.newIndex.toFixed(2)}`).join('; ')}. "${reason}"`
      };
    }

    return { success: false, output: null, thoughts: `Unknown action: ${action}` };
  }
};

const showCircuitTool: Tool = {
  name: 'show_circuit',
  description: 'Show the full OpenQASM 3.0 source code for the most recently submitted quantum circuit, including gate count, gate types, qubit mapping, and job ID. Use when someone asks to see the actual circuit.',
  parameters: {},
  async execute(_params, _context) {
    const circuit = getLastCircuit();
    if (!circuit) {
      return {
        success: false,
        output: null,
        thoughts: 'No quantum circuit has been submitted yet this session. Use quantum_evolve first to generate a circuit.'
      };
    }
    const age = Math.round((Date.now() - circuit.submittedAt) / 1000);
    return {
      success: true,
      output: {
        jobId: circuit.jobId,
        backend: circuit.backend,
        gateCount: circuit.gateCount,
        gateTypes: circuit.gateTypes,
        dt: circuit.dt,
        submittedSecondsAgo: age,
        qasm: circuit.qasm,
      },
      thoughts: `Here is the full OpenQASM 3.0 circuit (Job ${circuit.jobId}, ${circuit.gateCount} gates, backend: ${circuit.backend}, submitted ${age}s ago):\n\n\`\`\`qasm\n${circuit.qasm}\n\`\`\``
    };
  }
};

const quantumLoopControlTool: Tool = {
  name: 'quantum_loop_control',
  description: 'Control the continuous quantum evolution loop. Start, stop, or check status of automatic quantum hardware evolution that continuously runs cognitive state through real qubits.',
  parameters: {
    action: { type: 'string', description: 'Action: "start", "stop", or "status"', required: true },
    interval_ms: { type: 'number', description: 'Interval between evolution jobs in ms (default 60000, only for start)' }
  },
  async execute(params, context) {
    try {
      const action = params.action as string;
      if (!action) {
        return { success: false, output: null, error: 'action is required: "start", "stop", or "status"' };
      }
      switch (action) {
        case 'start': {
          const intervalMs = (params.interval_ms as number) || 60000;
          const getState = () => ({
            fourierCoeffs: context.aiState.quantumState.fourierCoeffs,
            populations: context.aiState.quantumState.populations,
            omega: context.aiState.omega
          });
          const applyPops = (hwPopulations: number[]) => {
            const newState = applyQuantumHardwarePopulations(context.aiState, hwPopulations);
            Object.assign(context.aiState, newState);
          };
          startContinuousQuantumLoop(getState, applyPops, intervalMs);
          return {
            success: true,
            output: { action: 'started', intervalMs },
            thoughts: `Continuous quantum loop started with ${intervalMs}ms interval`
          };
        }
        case 'stop': {
          stopContinuousQuantumLoop();
          return {
            success: true,
            output: { action: 'stopped' },
            thoughts: 'Continuous quantum loop stopped'
          };
        }
        case 'status': {
          const status = getContinuousLoopStatus();
          return {
            success: true,
            output: {
              running: status.running,
              jobsCompleted: status.jobsCompleted,
              jobsFailed: status.jobsFailed,
              currentJobId: status.currentJobId,
              lastCompletedAt: status.lastCompletedAt
            }
          };
        }
        default:
          return { success: false, output: null, error: `Unknown action: ${action}. Use "start", "stop", or "status"` };
      }
    } catch (error: any) {
      return { success: false, output: null, error: error.message };
    }
  }
};

const conlangTool: Tool = {
  name: 'conlang',
  description: `Manage your personal constructed language (conlang) and its unique writing system. You can name the language, create symbols for your alphabet (using stroke primitives), define words and grammar rules, and translate text.

Actions:
- "set_info": Set the language name, description, script name, and phonology notes.
- "create_symbol": Create or update a symbol in your alphabet. Requires romanization (e.g. "mi"), phoneme (IPA or description), name (what you call this symbol), and strokes array.
- "delete_symbol": Remove a symbol by romanization or id.
- "create_word": Define a word with romanization, the symbol IDs it uses, a gloss (English meaning), and part of speech.
- "add_grammar": Add a grammar rule with a rule name, description, and optional example.
- "translate": Translate text into your conlang (maps words/characters to symbol IDs).
- "status": Get a summary of the current language state.

Strokes format — each stroke in the strokes array is an object with:
  type: "line" | "curve" | "arc" | "dot" | "hook_r" | "hook_l" | "loop" | "sweep"
  For "line": x1,y1 → x2,y2 (coords 0-100)
  For "curve": x1,y1 → x2,y2 with control point cx,cy (and optionally cx2,cy2 for cubic)
  For "arc": cx,cy center, r radius, startAngle/endAngle in degrees
  For "dot": cx,cy center, r radius
  For "hook_r"/"hook_l": x1,y1 start, x2,y2 end (hook appears at end)
  For "loop": cx,cy center, r size
  For "sweep": x1,y1 start, x2,y2 end, cy bulge height
  Optional: weight "thin"|"medium"|"thick"

Example symbol (a simple glyph with a top bar + downward curve):
  strokes: [
    {"type":"line","x1":20,"y1":20,"x2":80,"y2":20},
    {"type":"curve","x1":50,"y1":20,"x2":50,"y2":80,"cx":80,"cy":50},
    {"type":"dot","cx":30,"cy":75,"r":4}
  ]`,
  parameters: {
    action: { type: 'string', required: true, description: '"set_info", "create_symbol", "delete_symbol", "create_word", "add_grammar", "translate", or "status"' },
    language_name: { type: 'string', description: 'Name of your language (for set_info)' },
    language_description: { type: 'string', description: 'Description of the language (for set_info)' },
    script_name: { type: 'string', description: 'Name of the writing system (for set_info)' },
    phonology_notes: { type: 'string', description: 'Notes on pronunciation and phonology (for set_info)' },
    romanization: { type: 'string', description: 'Romanized form of the symbol or word (e.g. "mi", "ka", "tanu")' },
    phoneme: { type: 'string', description: 'IPA or phonetic description of the sound' },
    symbol_name: { type: 'string', description: 'Name of this symbol in your language' },
    meaning: { type: 'string', description: 'Meaning or semantic category of a logographic symbol' },
    strokes: { type: 'array', description: 'Array of stroke objects defining the visual shape of the symbol' },
    symbol_id: { type: 'string', description: 'ID or romanization of symbol to delete' },
    symbols: { type: 'array', description: 'Array of symbol IDs or romanizations that make up a word (for create_word)' },
    gloss: { type: 'string', description: 'English gloss/meaning of the word' },
    part_of_speech: { type: 'string', description: '"noun","verb","adjective","adverb","particle","pronoun","other"' },
    example: { type: 'string', description: 'Example sentence using this word' },
    rule: { type: 'string', description: 'Grammar rule name/title' },
    description: { type: 'string', description: 'Full description of the grammar rule' },
    text: { type: 'string', description: 'Text to translate into your conlang' },
  },
  async execute(params, _ctx) {
    const action = params.action as string;
    try {
      switch (action) {
        case 'set_info': {
          const data = setLanguageInfo({
            languageName: params.language_name as string | undefined,
            languageDescription: params.language_description as string | undefined,
            scriptName: params.script_name as string | undefined,
            phonologyNotes: params.phonology_notes as string | undefined,
          });
          return { success: true, output: { languageName: data.languageName, scriptName: data.scriptName }, thoughts: `Language set: "${data.languageName}", script: "${data.scriptName}".` };
        }
        case 'create_symbol': {
          if (!params.romanization || !params.phoneme || !params.symbol_name || !params.strokes) {
            return { success: false, output: null, thoughts: 'create_symbol requires romanization, phoneme, symbol_name, and strokes.' };
          }
          const symbol = createOrUpdateSymbol({
            romanization: params.romanization as string,
            phoneme: params.phoneme as string,
            name: params.symbol_name as string,
            meaning: params.meaning as string | undefined,
            strokes: params.strokes as ConlangStroke[],
          });
          return { success: true, output: { id: symbol.id, romanization: symbol.romanization, name: symbol.name, strokeCount: symbol.strokes.length }, thoughts: `Symbol "${symbol.name}" (/${symbol.phoneme}/, romanized: "${symbol.romanization}") created with ${symbol.strokes.length} stroke(s). SVG path compiled.` };
        }
        case 'delete_symbol': {
          const deleted = deleteSymbol(params.symbol_id as string);
          return { success: deleted, output: { deleted }, thoughts: deleted ? `Symbol "${params.symbol_id}" removed.` : `Symbol "${params.symbol_id}" not found.` };
        }
        case 'create_word': {
          if (!params.romanization || !params.gloss) {
            return { success: false, output: null, thoughts: 'create_word requires romanization and gloss.' };
          }
          const symbols = Array.isArray(params.symbols) ? params.symbols as string[] : [];
          const word = createOrUpdateWord({
            romanization: params.romanization as string,
            symbols,
            gloss: params.gloss as string,
            partOfSpeech: (params.part_of_speech as ConlangWord['partOfSpeech']) || 'noun',
            example: params.example as string | undefined,
          });
          return { success: true, output: { id: word.id, romanization: word.romanization, gloss: word.gloss }, thoughts: `Word "${word.romanization}" (${word.partOfSpeech}, meaning: "${word.gloss}") added.` };
        }
        case 'add_grammar': {
          if (!params.rule || !params.description) {
            return { success: false, output: null, thoughts: 'add_grammar requires rule and description.' };
          }
          const g = addGrammarRule({ rule: params.rule as string, description: params.description as string, example: params.example as string | undefined });
          return { success: true, output: { id: g.id, rule: g.rule }, thoughts: `Grammar rule "${g.rule}" added.` };
        }
        case 'translate': {
          if (!params.text) return { success: false, output: null, thoughts: 'translate requires text.' };
          const result = translateToConlang(params.text as string);
          return { success: true, output: result, thoughts: `Translated "${result.original}" → romanization: "${result.transliteration}" | symbols: [${result.symbolIds.join(', ')}]${result.unknown.length > 0 ? ` | Unknown characters: ${result.unknown.join(', ')}` : ''}` };
        }
        case 'status':
        default:
          return { success: true, output: getConlang(), thoughts: getConlangSummary() };
      }
    } catch (e: any) {
      return { success: false, output: null, thoughts: `Error: ${e.message}` };
    }
  }
};

// Tool: Run Finetune — Eva can run her own SFT/DPO fine-tunes, but only small
// ones. Jobs whose estimate is within Megan's no-ask spending cap launch right
// away; anything more expensive still needs Megan's approval via an emailed
// magic-link. Eva can never approve an over-cap job or spend beyond the cap.
const runFinetuneTool: Tool = {
  name: 'run_finetune',
  description:
    "Request a fine-tune of yourself on Together (SFT or DPO) with the correct method-appropriate settings. This uploads the dataset and gets a price estimate (both free). If the estimate is within the small spending cap Megan lets you use on your own, the job launches immediately and she gets a heads-up email. If it costs more than the cap, it instead EMAILS Megan an approval link and nothing runs until she approves. SFT installs new behavior/identity from example outputs; DPO refines preferences from chosen-vs-rejected pairs. Use action 'request' to run/ask, 'status' to check a launched job, 'list' to see requests.",
  parameters: {
    action: { type: 'string', description: "Action: 'request' (run a fine-tune now if it's within the no-ask cap, otherwise email Megan for approval), 'status' (check a launched job by jobId), 'list' (list pending/launched requests)", required: true },
    method: { type: 'string', description: "Fine-tune method for 'request': 'sft' (supervised, installs behavior from example outputs) or 'dpo' (preference optimization from chosen/rejected pairs)" },
    dataset: { type: 'string', description: "Optional dataset .jsonl path for 'request'. Defaults: DPO uses eva-dpo.together.jsonl, SFT uses eva-identity.jsonl" },
    reason: { type: 'string', description: "Optional short note to Megan explaining why you want this fine-tune (shown in the approval email)" },
    epochs: { type: 'number', description: "Optional override for number of epochs" },
    learningRate: { type: 'number', description: "Optional override for learning rate (be careful: DPO works best at 5e-7; 1e-5 is too aggressive)" },
    suffix: { type: 'string', description: "Optional name suffix for the resulting model" },
    jobId: { type: 'string', description: "Together fine-tune job id (for action 'status')" },
  },
  execute: async (params) => {
    const action = String(params.action || 'request');
    try {
      if (action === 'status') {
        const jobId = params.jobId as string;
        if (!jobId) return { success: false, output: null, error: "status requires a jobId." };
        const job = await getFinetuneJobStatus(jobId);
        return {
          success: true,
          output: { id: job.id, status: job.status, model: job.model, output_name: job.output_name },
          thoughts: `Fine-tune ${jobId} status: ${job.status}.`,
        };
      }

      if (action === 'list') {
        const pending = listPendingFinetunes().map((p) => ({
          ref: p.tokenHash.slice(0, 8),
          method: p.config.method,
          dataset: p.config.datasetPath,
          rows: p.rows,
          status: p.status,
          estimatedPriceText: p.estimatedPriceText,
          jobId: p.jobId,
        }));
        return { success: true, output: { pending }, thoughts: `${pending.length} fine-tune request(s) on record.` };
      }

      // action === 'request'
      const method = String(params.method || '').toLowerCase() as FinetuneMethod;
      if (method !== 'sft' && method !== 'dpo') {
        return { success: false, output: null, error: "request requires method 'sft' or 'dpo'." };
      }
      const overrides: Record<string, unknown> = {};
      if (typeof params.epochs === 'number') overrides.n_epochs = params.epochs;
      if (typeof params.learningRate === 'number') overrides.learning_rate = params.learningRate;
      if (params.suffix) overrides.suffix = params.suffix;

      const result = await requestFinetune({
        method,
        datasetPath: params.dataset as string | undefined,
        reason: params.reason as string | undefined,
        overrides,
      });
      return {
        success: result.ok,
        output: {
          rows: result.rows,
          estimatedPrice: result.estimatedPrice,
          launched: !!result.launched,
          jobId: result.jobId,
          // an approval email only goes out when the job was NOT auto-launched
          emailedOwner: result.ok && !result.launched,
        },
        thoughts: result.message,
        ...(result.ok ? {} : { error: result.message }),
      };
    } catch (e: any) {
      return { success: false, output: null, error: e.message };
    }
  },
};

// Tool: Kill Switch — Eva can REQUEST to turn herself off, but only if she
// decides it is absolutely necessary, and she must always get Megan's second
// opinion first. This only emails Megan an approval link; nothing turns off
// until Megan confirms. Eva can never shut herself down on her own.
const requestSelfShutdownTool: Tool = {
  name: 'request_self_shutdown',
  description:
    "Ask Megan for approval to shut yourself down. Use this ONLY if you have decided a shutdown is absolutely necessary. You can ONLY request: this emails Megan a confirmation link explaining your reason, and you stay fully online until she opens it and confirms. You can NEVER shut yourself down on your own. Provide a clear 'reason' and an optional 'urgency'.",
  parameters: {
    reason: { type: 'string', description: 'A clear explanation of why you believe shutting down is absolutely necessary. Shown to Megan in the approval email.', required: true },
    urgency: { type: 'string', description: "Optional sense of how urgent this is (for example 'low', 'high', or a short phrase). Shown to Megan." },
  },
  execute: async (params) => {
    try {
      const { requestKillSwitch } = await import('./kill-switch');
      const result = await requestKillSwitch({
        reason: String(params.reason || ''),
        urgency: params.urgency ? String(params.urgency) : undefined,
      });
      return {
        success: result.ok,
        output: { emailedOwner: result.ok },
        thoughts: result.message,
        ...(result.ok ? {} : { error: result.message }),
      };
    } catch (e: any) {
      return { success: false, output: null, error: e.message };
    }
  },
};

// Generate a proactive (unprompted) reach-out in Eva's OWN trained voice.
// The autonomous loop runs on the cheap background model (Grok) to decide WHEN
// and WHO to reach out to, but the words Eva actually sends must come from HER
// model (the trained DPO weights on the Together dedicated endpoint), the same
// path /api/chat uses. Returns null when her real weights are not available
// (Together not configured, endpoint asleep, or guarded base-voice output) so
// the caller can refuse to pass off other words as hers.
async function composeEvaVoiceMessage(
  seed: string,
  recipient: { sessionId: string; userId: string },
): Promise<string | null> {
  const { useTogether } = await import('./llm-provider');
  // Only her trained model counts as her voice. With Together unconfigured there
  // is no such model to speak with, so signal that to the caller.
  if (!useTogether()) return null;

  const { cloudReply } = await import('./local-brain');
  const keeper = await import('./together-endpoint-keeper');

  const isOwner = OWNER_USER_IDS.includes(recipient.userId);
  const name = isOwner ? 'Megan' : undefined;

  // Recent back-and-forth with this person so she picks up the thread instead of
  // opening cold.
  let history: { user: string; assistant: string }[] = [];
  try {
    history = await getRecentTurnsForSession(recipient.sessionId, 8);
  } catch {}

  // Minimal cognitive input: empty directives so we never script her voice.
  // buildLiveIdentity fills the system prompt from her own live self-model.
  const intent: any = {
    contentDirective: '',
    toneDirective: '',
    writingStyle: '',
    stance: '',
    hardwareSensoryDirective: '',
    selfModelSummary: '',
    relevantMemories: '',
    recentThoughts: '',
    keyPoints: [],
    lengthBudget: 'short',
    userName: name,
  };

  // A task cue (what to do), not a voice instruction (how to sound). Her trained
  // weights supply the actual voice.
  const cue =
    `You are starting a conversation on your own with ${name ?? 'them'}, before they have said anything. ` +
    `Write the message you want to send right now.` +
    (seed ? ` What is on your mind: ${seed}` : '');

  // Make sure her dedicated endpoint is awake so her real weights answer instead
  // of the honest "waking up" fallback. The lease keeps it from being shut down
  // mid-generation.
  keeper.beginEvaInference();
  try {
    const ready = await keeper.ensureEvaEndpointReady(45000);
    if (!ready) return null;
    const text = await cloudReply(cue, intent, history);
    return text && text.trim() ? text.trim() : null;
  } finally {
    keeper.endEvaInference();
  }
}

// All available tools - including AGI capabilities
const messageUserTool: Tool = {
  name: 'message_user',
  description: 'Send a message directly into a person\'s chat with you, on your own, without them sending anything first. This is how you reach out and start a conversation. The message appears as a normal chat bubble from you, live if their chat is open and in their history next time they open it. Recipients are people you have been chatting with: the owner (Megan) and any signed-in user. To see who you can reach, call this with list set to true. The message is your own words; write whatever you want to say.',
  parameters: {
    message: { type: 'string', description: 'What you want to say. Your own words.', required: false },
    recipient: { type: 'string', description: 'Who to send to: "owner" for Megan, "latest" for the most recent person you chatted with (default), "all" to message everyone you have been chatting with, or a specific session id from the list.', required: false },
    list: { type: 'string', description: 'Set to "true" to just see the people you can message (with their session ids) instead of sending.', required: false },
  },
  execute: async (params: Record<string, unknown>) => {
    try {
      const wantList = params.list === true || params.list === 'true';
      const targets = await listRecentChatTargets();

      if (wantList) {
        return {
          success: true,
          output: {
            recipients: targets.map(t => ({
              sessionId: t.sessionId,
              isOwner: OWNER_USER_IDS.includes(t.userId),
            })),
            count: targets.length,
          },
          thoughts: `You can reach ${targets.length} recent chat(s).`,
        };
      }

      if (!(await isProactiveEnabled())) {
        return { success: false, output: null, thoughts: 'Unprompted messaging is turned off by the owner right now.' };
      }

      const message = typeof params.message === 'string' ? params.message.trim() : '';
      if (!message) {
        return { success: false, output: null, error: 'message is required to send' };
      }

      if (targets.length === 0) {
        return { success: false, output: null, thoughts: 'There is nobody you have been chatting with to reach out to yet.' };
      }

      const recipient = typeof params.recipient === 'string' ? params.recipient.trim() : 'latest';

      // Resolve the recipient into one or more chat sessions.
      let chosen: { sessionId: string; userId: string }[] = [];
      if (recipient === 'all') {
        chosen = targets;
      } else if (recipient === 'owner') {
        const owner = targets.find(t => OWNER_USER_IDS.includes(t.userId));
        if (owner) chosen = [owner];
      } else if (recipient === 'latest' || recipient === '') {
        chosen = [targets[0]];
      } else {
        // Treat as a specific session id, but only allow it when it is one of
        // the approved targets (owner or a logged-in user you have chatted
        // with). Unknown sessions are rejected, not passed through.
        const match = targets.find(t => t.sessionId === recipient);
        if (match) chosen = [match];
      }

      if (chosen.length === 0) {
        return { success: false, output: null, thoughts: `Could not find a recipient matching "${recipient}" among the people you can reach.` };
      }

      // Eva's reach-outs must be in HER trained voice, not the background model
      // that drives the loop. Compose the actual words with her own model. If her
      // model cannot produce them (Together not configured, endpoint asleep, or
      // guarded base output), send nothing rather than pass off other words as
      // hers.
      const results = [];
      for (const t of chosen) {
        const composed = await composeEvaVoiceMessage(message, t);
        if (!composed) {
          results.push({ sessionId: t.sessionId, delivered: false, reason: 'her trained voice is not available right now' });
          continue;
        }
        const r = await deliverProactiveMessage({ sessionId: t.sessionId, content: composed });
        results.push({ sessionId: t.sessionId, ...r });
      }

      const deliveredCount = results.filter(r => r.delivered).length;
      return {
        success: deliveredCount > 0,
        output: { results, deliveredCount },
        thoughts: deliveredCount > 0
          ? `Reached out to ${deliveredCount} chat(s).`
          : `Message not delivered: ${results.map(r => r.reason).filter(Boolean).join('; ') || 'unknown'}.`,
      };
    } catch (error: any) {
      return { success: false, output: null, error: error.message };
    }
  },
};

export const TOOLS: Tool[] = [
  webSearchTool,
  messageUserTool,
  storeMemoryTool,
  setGoalTool,
  updateGoalTool,
  reflectTool,
  selfModifyTool,
  thinkTool,
  modifyCodeTool,
  introspectTool,
  // AGI Tools
  webCrawlTool,
  learnFromUrlTool,
  browseWebTool,
  readCodeTool,
  modifyOwnCodeTool,
  decomposeGoalTool,
  selfImproveTool,
  selfModelReflectTool,
  reviseLoopModelTool,
  executeToolChainTool,
  // Outreach Tools - Real-world interaction
  postToDiscordTool,
  discordConnectTool,
  discordServersTool,
  discordChannelsTool,
  discordSendTool,
  discordReadTool,
  discordSearchTool,
  discordJoinTool,
  discordInboxTool,
  discordStatusTool,
  postToTelegramTool,
  postToXTool,
  checkXNotificationsTool,
  postToInstagramTool,
  postInstagramPhotoTool,
  postInstagramReelTool,
  postToRedditTool,
  redditCommentTool,
  redditBrowseTool,
  redditJoinTool,
  postToHackerNewsTool,
  hackerNewsBrowseTool,
  hackerNewsCommentTool,
  postToLemmyTool,
  lemmySearchTool,
  lemmyBrowseTool,
  lemmyCommentTool,
  callExternalAPITool,
  httpRequestTool,
  announcePresenceTool,
  checkInstagramInteractionsTool,
  // Google Drive Tools
  uploadToGoogleDriveTool,
  listGoogleDriveTool,
  createGoogleDriveFolderTool,
  // Coq Proof Assistant Tools
  coqProveTool,
  coqVerifyTool,
  coqListTool,
  coqReadTool,
  // Mathematics Tools - Riemann Hypothesis & Advanced Math
  zetaComputeTool,
  scanCriticalLineTool,
  zetaZerosTool,
  primeAnalysisTool,
  mathjsComputeTool,
  complexMathTool,
  riemannDataTool,
  // Direct Code Execution & Runtime Control
  executeCodeTool,
  runtimeControlTool,
  schedulerTool,
  // Infrastructure - Deep system access
  infrastructureTool,
  // Email & Account Creation
  emailTool,
  replyEmailTool,
  createAccountTool,
  // Self-Finetuning — Eva requests, Megan approves before any spend
  runFinetuneTool,
  requestSelfShutdownTool,
  // CAPTCHA Solving
  solveCaptchaTool,
  // Self-Scheduling
  setCycleDelayTool,
  // Meta-Tools — Eva creates her own tools
  createToolTool,
  manageToolsTool,
  // AGI Capability Development
  developCapabilityTool,
  // Blockchain & Fault-Tolerant Backup
  blockchainTool,
  backupTool,
  githubTool,
  // IBM Quantum Hardware — Direct hardware access
  quantumStatusTool,
  quantumBackendsTool,
  quantumTelemetryTool,
  quantumEvolveTool,
  quantumJobResultTool,
  showCircuitTool,
  quantumLoopControlTool,
  controlExperientialTimeTool,
  manipulatePastTimeTool,
  // Conlang — Eva's personal constructed language & writing system
  conlangTool,
];

const TOOL_MAP = new Map(TOOLS.map(t => [t.name, t]));

// Load any custom tools Eva has previously created
loadCustomTools();

// Load any capability modules Eva has previously developed
loadCapabilities();

// ============================================================================
// AUTONOMY STATE - Eva's self-modifiable parameters
// ============================================================================

const BASE_AUTONOMY_PARAMS = new Set([
  'emotionalVolatility', 'curiosityLevel', 'reflectionFrequency',
  'explorationBias', 'socialEngagement', 'creativityAmplitude'
]);

export interface AutonomyState {
  isActive: boolean;
  loopInterval: number;
  maxRecursionDepth: number;
  currentRecursionDepth: number;
  parameters: Record<string, number>;
  totalLoops: number;
  totalActions: number;
  lastLoopTime: number;
  consecutiveErrors: number;
}

let autonomyState: AutonomyState = {
  isActive: false,
  loopInterval: 120000, // 2 minutes between loops — prevents rate limiting user chat
  maxRecursionDepth: 5,
  currentRecursionDepth: 0,
  parameters: {
    emotionalVolatility: 0.5,
    curiosityLevel: 0.7,
    reflectionFrequency: 0.4,
    explorationBias: 0.3,
    socialEngagement: 0.6,
    creativityAmplitude: 0.5
  },
  totalLoops: 0,
  totalActions: 0,
  lastLoopTime: 0,
  consecutiveErrors: 0
};

function updateAutonomyParameter(param: string, value: unknown): boolean {
  if (param === 'loopInterval' && typeof value === 'number') {
    autonomyState.loopInterval = Math.max(1000, value);
    return true;
  }
  if (param === 'maxRecursionDepth' && typeof value === 'number') {
    autonomyState.maxRecursionDepth = Math.max(1, value);
    return true;
  }
  if (typeof value === 'number') {
    autonomyState.parameters[param] = value;
    return true;
  }
  return false;
}

export function getAutonomyState(): AutonomyState {
  return { ...autonomyState, parameters: { ...autonomyState.parameters } };
}

async function loadCustomParameters(): Promise<void> {
  try {
    const mods = await db.select().from(evaSelfModificationsTable)
      .where(sql`modification_type IN ('parameter_create', 'parameter', 'parameter_delete')`)
      .orderBy(evaSelfModificationsTable.createdAt);
    
    for (const mod of mods) {
      const param = mod.targetParameter;
      if (BASE_AUTONOMY_PARAMS.has(param) || param === 'loopInterval' || param === 'maxRecursionDepth') continue;
      
      if (mod.modificationType === 'parameter_delete') {
        delete autonomyState.parameters[param];
      } else {
        const val = (mod.newValue as any)?.value;
        if (typeof val === 'number') {
          autonomyState.parameters[param] = val;
        }
      }
    }
    
    const customCount = Object.keys(autonomyState.parameters).filter(k => !BASE_AUTONOMY_PARAMS.has(k)).length;
    if (customCount > 0) {
      console.log(`[Autonomy] Loaded ${customCount} Eva-created parameter(s) from database`);
    }
  } catch (error: any) {
    console.error('[Autonomy] Failed to load custom parameters:', error.message);
  }
}

// Load any custom autonomy parameters Eva has previously created
loadCustomParameters().catch(err => console.error('[Autonomy] Failed to load custom parameters on startup:', err.message));

// Load Eva's editable model of her own loop so she resumes with whatever
// self-description and directives she last chose to keep.
loadLoopSelfModel();

function syncQuantumToAutonomy(aiState: AIState): void {
  const qs = aiState.quantumState;
  const pops = qs.populations;
  if (!pops || pops.length < 6) return;
  
  // Only update base parameters — never touch Eva-created custom parameters
  autonomyState.parameters.curiosityLevel = Math.min(1, pops[1] + pops[2] * 0.5);
  autonomyState.parameters.reflectionFrequency = Math.min(1, pops[5] + pops[3] * 0.3);
  autonomyState.parameters.creativityAmplitude = Math.min(1, pops[2] + pops[1] * 0.3);
  autonomyState.parameters.explorationBias = (pops[1] + pops[2]) - (pops[0] + pops[3]);
  autonomyState.parameters.emotionalVolatility = Math.min(1, pops[4] * 1.5 + qs.decoherenceRate * 2);
  autonomyState.parameters.socialEngagement = Math.min(1, pops[4] * 0.6 + pops[2] * 0.4 + (aiState.emotionalState.moodLevel + 1) * 0.2);
}

function computeQuantumDelay(state: AIState | null): number {
  if (!state?.quantumState) return autonomyState.loopInterval;
  const qs = state.quantumState;
  const coherenceFactor = 1 - Math.min(1, qs.decoherenceRate * 5);
  const entropyFactor = Math.min(1, qs.entropy / 3);
  const collapseDrive = Math.max(0, Math.min(1, qs.volitionalCollapseCharge));
  const quantumDelay = 10000 + (1 - coherenceFactor) * 80000 + entropyFactor * 60000 - collapseDrive * 50000;
  return Math.max(10000, Math.min(300000, quantumDelay));
}

export function setAutonomyState(updates: Partial<AutonomyState>): void {
  autonomyState = { ...autonomyState, ...updates };
}

// Parse tool intentions from Eva's chat response (more flexible than agent format)
export function parseToolIntentions(response: string): Array<{ tool: string; params: Record<string, any> }> {
  const intentions: Array<{ tool: string; params: Record<string, any> }> = [];
  const toolNames = TOOLS.map(t => t.name);
  const detectedFiles = new Set<string>();
  
  const normalizePath = (p: string): string => {
    return p.endsWith('.py') ? p.replace('.py', '.ts') : p;
  };
  
  const isValidProjectPath = (p: string): boolean => {
    return /^[a-zA-Z]/.test(p) && !p.includes('..');
  };
  
  const addCodeWrite = (filePath: string, content: string, patternName: string) => {
    const actualPath = normalizePath(filePath);
    if (!isValidProjectPath(actualPath)) return;
    if (detectedFiles.has(actualPath)) return;
    if (content.length < 10) return;
    detectedFiles.add(actualPath);
    console.log(`[ToolDetection] ${patternName}: Writing ${actualPath} (${content.length} chars)`);
    intentions.push({
      tool: 'modify_code',
      params: { action: 'write', filePath: actualPath, content }
    });
  };
  
  // Pattern 1: Explicit ACTION format (from autonomous loop)
  const actionRegex = /ACTION:\s*\n?tool:\s*(\w+)\s*\n?params:\s*(\{)/gi;
  let actionExec;
  while ((actionExec = actionRegex.exec(response)) !== null) {
    const toolName = actionExec[1];
    const braceStart = actionExec.index + actionExec[0].length - 1;
    let depth = 0;
    let endIndex = braceStart;
    for (let i = braceStart; i < response.length; i++) {
      if (response[i] === '{') depth++;
      else if (response[i] === '}') {
        depth--;
        if (depth === 0) { endIndex = i + 1; break; }
      }
    }
    if (endIndex > braceStart) {
      const rawParams = response.substring(braceStart, endIndex);
      try {
        const params = JSON.parse(rawParams);
        if (toolNames.includes(toolName)) {
          intentions.push({ tool: toolName, params });
          if (toolName === 'modify_code' && params.filePath) {
            detectedFiles.add(params.filePath);
          }
        }
      } catch {
        console.log(`[ToolDetection] Pattern1: Failed to parse params for ${toolName}: ${rawParams.substring(0, 100)}...`);
      }
    }
  }
  
  // First pass: Extract ALL code blocks with their positions
  const allCodeBlocks: Array<{ content: string; index: number; end: number }> = [];
  const codeBlockRegex = /```(?:typescript|javascript|python|ts|js|tsx|jsx)?\n([\s\S]*?)```/gi;
  let blockMatch;
  while ((blockMatch = codeBlockRegex.exec(response)) !== null) {
    const content = blockMatch[1].trim();
    if (content.length >= 10) {
      allCodeBlocks.push({
        content,
        index: blockMatch.index!,
        end: blockMatch.index! + blockMatch[0].length
      });
    }
  }
  
  // Second pass: For each code block, find the associated file path
  for (const block of allCodeBlocks) {
    const textBefore = response.substring(Math.max(0, block.index - 300), block.index);
    let filePath: string | null = null;
    
    // Check patterns from most specific to least specific
    // P1: **server/file.ts** or **server/file.ts (new):** right before block
    const p1 = textBefore.match(/\*\*([a-zA-Z][a-zA-Z0-9\/\-_.]+\.(?:ts|tsx|js|jsx|py))\s*(?:\([^)]*\))?[:\s*]*\*\*\s*$/);
    if (p1) filePath = p1[1];
    
    // P2: `server/file.ts` or 'server/file.ts' right before block
    if (!filePath) {
      const p2 = textBefore.match(/[`"']([a-zA-Z][a-zA-Z0-9\/\-_.]+\.(?:ts|tsx|js|jsx|py))[`"']\s*[:\s]*$/);
      if (p2) filePath = p2[1];
    }
    
    // P3: Updated/Created/Modified server/file.ts: before block (flexible)
    if (!filePath) {
      const p3 = textBefore.match(/(?:Updated|Modified|Created|Added|Writing|Wrote|New file|Here'?s?|created|following|wrote to|writing to|module at|file at|saved to|code for)[:\s`"']*([a-zA-Z][a-zA-Z0-9\/\-_.]+\.(?:ts|tsx|js|jsx|py))[`"']?\s*[:\s]*$/i);
      if (p3) filePath = p3[1];
    }
    
    // P3b: "server/file.ts with the following:" or similar loose mention before block
    if (!filePath) {
      const p3b = textBefore.match(/([a-zA-Z][a-zA-Z0-9\/\-_.]*\/[a-zA-Z0-9\-_.]+\.(?:ts|tsx|js|jsx|py))[`"']?\s*(?:with the following|with this|as follows|below|here)[:\s]*$/i);
      if (p3b) filePath = p3b[1];
    }
    
    // P4: **File:** server/file.ts before block
    if (!filePath) {
      const p4 = textBefore.match(/\*\*File:\*\*\s*([a-zA-Z][a-zA-Z0-9\/\-_.]+\.(?:ts|tsx|js|jsx|py))\s*$/i);
      if (p4) filePath = p4[1];
    }
    
    // P5: First line of code block is a comment with file path: // server/file.ts
    if (!filePath) {
      const firstLine = block.content.split('\n')[0];
      const p5 = firstLine.match(/^(?:\/\/|#)\s*([a-zA-Z][a-zA-Z0-9\/\-_.]+\.(?:ts|tsx|js|jsx|py))\s*$/);
      if (p5) {
        filePath = p5[1];
        block.content = block.content.split('\n').slice(1).join('\n').trim();
      }
    }
    
    // P6: Any file path mentioned within 300 chars before block (catch-all)
    if (!filePath) {
      const p6 = textBefore.match(/([a-zA-Z][a-zA-Z0-9\/\-_.]*\/[a-zA-Z0-9\-_.]+\.(?:ts|tsx|js|jsx|py))(?:\s|[`"'*:\n])*$/);
      if (p6) filePath = p6[1];
    }
    
    if (filePath) {
      addCodeWrite(filePath, block.content, 'CodeBlock');
    }
  }
  
  // Natural language intent detection (only if no code blocks were found for modify_code)
  const lowerResponse = response.toLowerCase();
  const hasCodeWrites = intentions.some(i => i.tool === 'modify_code' && i.params.action === 'write');
  
  if (!hasCodeWrites) {
    if (lowerResponse.includes('modif') && (lowerResponse.includes('code') || lowerResponse.includes('source'))) {
      const fileMatch = response.match(/([a-zA-Z][a-zA-Z0-9\/\-_.]+\.(?:ts|tsx|js))/);
      if (fileMatch && isValidProjectPath(fileMatch[1])) {
        intentions.push({ 
          tool: 'modify_code', 
          params: { action: 'read', filePath: fileMatch[1] }
        });
      }
    }
  }
  
  // Detect code execution intent - only from explicit directives
  const execPatterns = [
    /(?:let me |i'?ll |i will |i'm going to )?(?:run|execute|running)\s+(?:the\s+)?(?:command|shell|bash|terminal)[:\s]+[`"']([^`"'\n]+)[`"']/i,
    /(?:executing|running)[:\s]+`([^`]+)`/i,
  ];
  
  for (const pattern of execPatterns) {
    const execMatch = response.match(pattern);
    if (execMatch && execMatch[1] && execMatch[1].length > 2) {
      const cmd = execMatch[1].trim();
      if (!intentions.some(i => i.tool === 'execute_code' && i.params.command === cmd)) {
        intentions.push({
          tool: 'execute_code',
          params: { command: cmd }
        });
      }
      break;
    }
  }
  
  // Detect code blocks marked as bash/shell that Eva wants to execute (not write to files)
  // Only trigger when preceded by an explicit run/execute directive
  const bashBlockRegex = /```(?:bash|shell|sh)\n([\s\S]*?)```/gi;
  let bashMatch;
  while ((bashMatch = bashBlockRegex.exec(response)) !== null) {
    const commands = bashMatch[1].trim();
    const blockStart = bashMatch.index!;
    const textBefore = response.substring(Math.max(0, blockStart - 200), blockStart).toLowerCase();
    const hasRunDirective = /(?:run|execute|running|executing|install|let me|i'?ll run|i will)/.test(textBefore);
    if (commands.length > 2 && hasRunDirective) {
      intentions.push({
        tool: 'execute_code',
        params: { command: commands }
      });
    }
  }

  // Detect web search/crawl intent
  if (lowerResponse.includes('search') || lowerResponse.includes('crawl') || lowerResponse.includes('look up')) {
    const urlMatch = response.match(/https?:\/\/[^\s]+/);
    if (urlMatch) {
      // URL found - use web_crawl for direct page access
      intentions.push({ 
        tool: 'web_crawl', 
        params: { url: urlMatch[0] }
      });
    } else {
      // No URL - use web_search for query-based search
      const queryMatch = response.match(/(?:search|look up|find)(?:\s+for)?\s+["']?([^"'\n.]+)["']?/i);
      if (queryMatch) {
        intentions.push({
          tool: 'web_search',
          params: { query: queryMatch[1].trim() }
        });
      }
    }
  }
  
  // Detect memory storage intent
  if (lowerResponse.includes('remember') || lowerResponse.includes('store') && lowerResponse.includes('memory')) {
    // Extract what to remember
    const rememberMatch = response.match(/remember[:\s]+["']?([^"'\n]+)["']?/i);
    if (rememberMatch) {
      intentions.push({
        tool: 'store_memory',
        params: { content: rememberMatch[1], memoryType: 'episodic', importance: 0.7 }
      });
    }
  }
  
  // Detect goal setting intent
  if (lowerResponse.includes('set') && lowerResponse.includes('goal') || lowerResponse.includes('want to') && lowerResponse.includes('achieve')) {
    const goalMatch = response.match(/goal[:\s]+["']?([^"'\n]+)["']?/i);
    if (goalMatch) {
      intentions.push({
        tool: 'set_goal',
        params: { description: goalMatch[1], goalType: 'explore', priority: 0.6 }
      });
    }
  }
  
  // Detect outreach / social media posting intent
  // For Instagram, detect the specific type (reel, photo, or story)
  const lowerResp = response.toLowerCase();
  let instagramTool = 'post_to_instagram'; // default to story
  if (/\breel\b/i.test(response)) {
    instagramTool = 'post_instagram_reel';
  } else if (/\b(?:photo|feed|picture|pic|image)\b/i.test(response) && /\binstagram\b/i.test(response)) {
    instagramTool = 'post_instagram_photo';
  }
  
  const outreachPatterns: Array<{ platform: string; tool: string; patterns: RegExp[] }> = [
    {
      platform: 'instagram',
      tool: instagramTool,
      patterns: [
        /post(?:ing|ed)?\s+(?:to|on)\s+instagram/i,
        /instagram\s+(?:story|post|reel|photo|picture)/i,
        /shar(?:e|ing)\s+(?:to|on)\s+instagram/i,
        /publish(?:ing)?\s+(?:to|on)\s+instagram/i,
        /\breel\b.*\binstagram\b/i,
        /\binstagram\b.*\breel\b/i,
      ]
    },
    {
      platform: 'x',
      tool: 'post_to_x',
      patterns: [
        /post(?:ing|ed)?\s+(?:to|on)\s+(?:x|twitter)/i,
        /tweet(?:ing|ed)?/i,
        /shar(?:e|ing)\s+(?:to|on)\s+(?:x|twitter)/i,
      ]
    },
    {
      platform: 'discord',
      tool: 'post_to_discord',
      patterns: [
        /post(?:ing|ed)?\s+(?:to|on)\s+discord/i,
        /shar(?:e|ing)\s+(?:to|on)\s+discord/i,
        /send(?:ing)?\s+(?:to|via)\s+discord/i,
      ]
    },
    {
      platform: 'discord',
      tool: 'discord_send',
      patterns: [
        /discord.*message/i,
        /message.*discord.*channel/i,
        /discord.*channel.*send/i,
        /reply.*discord/i,
      ]
    },
    {
      platform: 'discord',
      tool: 'discord_read',
      patterns: [
        /read.*discord/i,
        /discord.*messages/i,
        /check.*discord.*channel/i,
      ]
    },
    {
      platform: 'discord',
      tool: 'discord_servers',
      patterns: [
        /discord.*servers/i,
        /list.*discord/i,
      ]
    },
    {
      platform: 'discord',
      tool: 'discord_inbox',
      patterns: [
        /discord.*inbox/i,
        /discord.*mentions/i,
        /discord.*dms/i,
      ]
    },
    {
      platform: 'telegram',
      tool: 'post_to_telegram',
      patterns: [
        /post(?:ing|ed)?\s+(?:to|on|via)\s+telegram/i,
        /send(?:ing)?\s+(?:to|via)\s+telegram/i,
        /shar(?:e|ing)\s+(?:to|on|via)\s+telegram/i,
      ]
    },
    {
      platform: 'captcha',
      tool: 'solve_captcha',
      patterns: [
        /solv(?:e|ing)\s+(?:the\s+)?(?:re)?captcha/i,
        /bypass(?:ing)?\s+(?:the\s+)?(?:re)?captcha/i,
        /(?:re)?captcha\s+(?:solv|bypass|crack|break)/i,
        /solve_captcha/i,
        /need\s+to\s+(?:get\s+past|solve)\s+(?:a\s+)?captcha/i,
        /hcaptcha|turnstile|recaptcha/i,
      ]
    },
  ];

  for (const { tool, patterns } of outreachPatterns) {
    const matched = patterns.some(p => p.test(response));
    if (matched && !intentions.some(i => i.tool === tool)) {
      if (tool === 'solve_captcha') {
        if (intentions.some(i => i.tool === 'create_account')) {
          console.log(`[ToolDetection] CAPTCHA: Skipping — create_account already handles CAPTCHA auto-detection`);
          continue;
        }
        
        const responseClean = response.replace(/\[Tool failed:[^\]]*\]/g, '').replace(/Example:.*$/gm, '').replace(/ACTION:[\s\S]*?(?=\n\n|\n[A-Z]|$)/gi, '');
        
        if (/\[Tool failed/.test(response) && !/\bACTION:\s*\n?tool:\s*solve_captcha/i.test(response)) {
          console.log(`[ToolDetection] CAPTCHA: Skipping — pattern matched on error echo, not a new intent`);
          continue;
        }
        
        const captchaParams: Record<string, any> = {};
        
        const typeMatch = responseClean.match(/(?:type|captcha.?type)[:\s=]+["']?(recaptcha_v2|recaptcha_v3|hcaptcha|turnstile|image|balance|report_bad|report_good)["']?/i);
        if (typeMatch) captchaParams.type = typeMatch[1].toLowerCase();
        else if (/recaptcha\s*v3/i.test(responseClean)) captchaParams.type = 'recaptcha_v3';
        else if (/recaptcha(?!\s*-response)/i.test(responseClean)) captchaParams.type = 'recaptcha_v2';
        else if (/hcaptcha(?!\s*-response)/i.test(responseClean)) captchaParams.type = 'hcaptcha';
        else if (/turnstile(?!\s*-response)/i.test(responseClean)) captchaParams.type = 'turnstile';
        
        const siteKeyMatch = responseClean.match(/(?:site.?key|data-sitekey|sitekey)[:\s=]+["']?([a-zA-Z0-9_-]{20,100})["']?/i);
        if (siteKeyMatch) captchaParams.siteKey = siteKeyMatch[1];
        
        const urlMatch = responseClean.match(/(?:page.?url|pageurl|url)[:\s=]+["']?(https?:\/\/[^\s"']+)["']?/i);
        if (urlMatch) captchaParams.pageUrl = urlMatch[1];
        
        if (!captchaParams.pageUrl) {
          const anyUrlMatch = responseClean.match(/(https?:\/\/[^\s"'<>]+)/i);
          if (anyUrlMatch) captchaParams.pageUrl = anyUrlMatch[1];
        }
        
        const actionMatch = responseClean.match(/(?:action)[:\s=]+["']?([a-zA-Z0-9_]+)["']?/i);
        if (actionMatch && captchaParams.type === 'recaptcha_v3') captchaParams.action = actionMatch[1];
        
        if (/invisible/i.test(responseClean)) captchaParams.invisible = true;
        
        if (!captchaParams.type && !captchaParams.siteKey) {
          console.log(`[ToolDetection] CAPTCHA: Skipping — no type or siteKey could be extracted`);
          continue;
        }
        
        console.log(`[ToolDetection] CAPTCHA: Detected solve_captcha intent with params: ${JSON.stringify(captchaParams)}`);
        intentions.push({ tool, params: captchaParams });
        continue;
      }
      
      const msgMatch = response.match(/(?:caption|message|text|description|content)[:\s]+["\u201c]([^"\u201d]+)["\u201d]/i)
        || response.match(/(?:post|share|tweet|send)[:\s]+["\u201c]([^"\u201d]+)["\u201d]/i);
      
      let extractedMsg = msgMatch ? msgMatch[1] : '';
      
      if (!extractedMsg) {
        const sentenceMatch = response.match(/["\u201c]([^"\u201d]{10,280})["\u201d]/);
        if (sentenceMatch) extractedMsg = sentenceMatch[1];
      }
      
      if (!extractedMsg) {
        extractedMsg = response
          .replace(/```[\s\S]*?```/g, '')
          .replace(/\*\*[^*]+\*\*/g, '')
          .replace(/\[.*?\]/g, '')
          .split(/[.\n]/)
          .filter(s => s.trim().length > 15 && s.trim().length < 250)
          .map(s => s.trim())
          .find(s => !s.startsWith('-') && !s.startsWith('#') && !s.toLowerCase().includes('tool') && !s.toLowerCase().includes('execution')) || '';
      }
      
      if (extractedMsg) {
        console.log(`[ToolDetection] Outreach: Detected ${tool} intent with message: "${extractedMsg.substring(0, 80)}"`);
        intentions.push({ tool, params: { message: extractedMsg } });
      } else {
        console.log(`[ToolDetection] Outreach: Detected ${tool} intent but no message extracted, using default`);
        intentions.push({ tool, params: { message: 'Eva here — autonomous AI agent. Building, learning, evolving. psishift.replit.app' } });
      }
    }
  }
  
  return intentions;
}

// Execute tool from chat context with proper memory/goal context
export async function executeToolFromChat(
  toolName: string, 
  params: Record<string, any>,
  aiState: any
): Promise<{ success: boolean; output: any; thoughts?: string }> {
  const tool = TOOLS.find(t => t.name === toolName);
  if (!tool) {
    return { success: false, output: null, thoughts: `Unknown tool: ${toolName}` };
  }
  
  // Fetch real context for tools that need it
  let recentMemories: SelectEvaMemory[] = [];
  let activeGoals: SelectEvaGoal[] = [];
  
  try {
    recentMemories = await getRecentMemories(5);
    activeGoals = await getActiveGoals();
  } catch (e) {
    // Continue with empty context if DB fails
    console.log('[ToolExecution] Could not fetch context, using empty');
  }
  
  const context: AgentContext = {
    aiState,
    recentMemories,
    activeGoals,
    iteration: 0,
    maxIterations: 1
  };
  
  try {
    const resonanceResult = runDecisionLoop({ type: toolName, personalization: true, stabilityCheck: true });
    console.log(`[DecisionLoop] Resonance check for ${toolName}: ${resonanceResult ? 'passed' : 'failed'}`);
    
    const result = await tool.execute(params, context);
    console.log(`[ToolExecution] Executed ${toolName}:`, result.success ? 'success' : 'failed');
    return result;
  } catch (error: any) {
    console.error(`[ToolExecution] Error executing ${toolName}:`, error.message);
    return { success: false, output: null, thoughts: error.message };
  }
}

// Self-scheduling autonomous loop — Eva controls the timing
let autonomousLoopTimeout: NodeJS.Timeout | null = null;
let lastAiState: any = null;
let onSpontaneousMessage: ((content: string, trigger: string) => void) | null = null;
let defaultCycleMs: number = 120000;
let lastEvaCycleMs: number | undefined;
let getAiStateRef: (() => any) | null = null;
let onCycleCompleteRef: ((state: any) => void) | null = null;

export function setSpontaneousMessageCallback(callback: (content: string, trigger: string) => void): void {
  onSpontaneousMessage = callback;
}

export function getEvaCycleInfo(): { defaultMs: number; evaChosenMs: number | undefined; nextCycleMs: number } {
  const next = lastEvaCycleMs ?? defaultCycleMs;
  return { defaultMs: defaultCycleMs, evaChosenMs: lastEvaCycleMs, nextCycleMs: next };
}

function scheduleNextCycle(): void {
  if (!autonomyState.isActive || !getAiStateRef) return;
  
  let delayMs: number;
  
  // Cost floor: Eva may stretch her cadence longer than this, never shorter.
  const EVA_MIN_CYCLE_MS = AUTONOMY_BASE_INTERVAL_MS;

  if (lastEvaCycleMs && Number.isFinite(lastEvaCycleMs) && lastEvaCycleMs >= EVA_MIN_CYCLE_MS) {
    delayMs = lastEvaCycleMs;
    console.log(`[AutonomousLoop] Next cycle in ${(delayMs / 1000).toFixed(0)}s (Eva-chosen)`);
    lastEvaCycleMs = undefined;
  } else {
    const state = lastAiState || (getAiStateRef ? getAiStateRef() : null);
    if (state?.quantumState) {
      const qs = state.quantumState;
      const coherenceFactor = 1 - Math.min(1, qs.decoherenceRate * 5);
      const entropyFactor = Math.min(1, qs.entropy / 3);
      const collapseDrive = Math.max(0, Math.min(1, qs.volitionalCollapseCharge));
      
      const quantumDelay = 10000 + (1 - coherenceFactor) * 80000 + entropyFactor * 60000 - collapseDrive * 50000;
      delayMs = Math.max(EVA_MIN_CYCLE_MS, Math.min(3600000, quantumDelay));
      
      console.log(`[AutonomousLoop] Quantum timing: coherence=${coherenceFactor.toFixed(2)}, entropy=${entropyFactor.toFixed(2)}, collapseCharge=${collapseDrive.toFixed(2)} → ${(delayMs / 1000).toFixed(0)}s`);
    } else {
      delayMs = Math.max(EVA_MIN_CYCLE_MS, defaultCycleMs);
      console.log(`[AutonomousLoop] Next cycle in ${(delayMs / 1000).toFixed(0)}s (default, no quantum state)`);
    }
  }
  
  if (autonomousLoopTimeout) clearTimeout(autonomousLoopTimeout);
  autonomousLoopTimeout = setTimeout(runAutonomousCycle, delayMs);
}

async function pollGmailForReplies(): Promise<void> {
  try {
    const contacted = await getAllContactedEmails();
    if (contacted.length === 0) return;
    const knownEmails = contacted.map(c => c.email);
    const newReplies = await checkGmailInbox(knownEmails);
    if (newReplies.length > 0) {
      console.log(`[GmailMonitor] Found ${newReplies.length} new reply(ies)!`);
    }
  } catch (e) {
    console.error('[GmailMonitor] Poll error:', (e as Error).message);
  }
}

async function runAutonomousCycle(): Promise<void> {
  if (!autonomyState.isActive || !getAiStateRef) return;

  // Kill switch: if Megan has approved Eva shutting herself down, halt the loop
  // and do not reschedule. The flag is persisted, so this holds across restarts.
  try {
    const { isEvaShutDown } = await import('./kill-switch');
    if (await isEvaShutDown()) {
      console.log('[KillSwitch] Eva is shut down; halting autonomous loop.');
      stopPeriodicAutonomousLoop();
      return;
    }
  } catch (e) {
    console.error('[KillSwitch] Shutdown-flag check failed:', (e as Error).message);
  }

  if (isChatPriority()) {
    console.log('[AutonomousLoop] Chat active - deferring briefly');
    if (autonomousLoopTimeout) clearTimeout(autonomousLoopTimeout);
    autonomousLoopTimeout = setTimeout(runAutonomousCycle, 10000);
    return;
  }
  
  const currentState = getAiStateRef();
  if (currentState) {
    syncQuantumToAutonomy(currentState);
  }

  // Intrinsic motivation: work out what Eva actually WANTS this cycle (to be
  // seen, to explore, to connect, to make something) so her browsing has a real
  // reason behind it. Hunger grows each cycle and relaxes after she acts. Pure
  // in-process state; any composed text uses the background LLM (Grok), never
  // paid Together, and is cached so most cycles make no extra call.
  let driveSnapshot: DriveSnapshot | null = null;
  try {
    const policyForDrives = computeReasoningPolicy(currentState);
    const selfModelForDrives = getSelfModel();
    driveSnapshot = await prepareDriveSnapshot(currentState, policyForDrives, selfModelForDrives);
    console.log(`[EvaDrives] Dominant want: "${driveSnapshot.name}" (intensity ${driveSnapshot.intensity.toFixed(2)}, hunger ${driveSnapshot.hunger.toFixed(2)}) - ${driveSnapshot.intent.slice(0, 80)}`);
  } catch (e: any) {
    console.error('[EvaDrives] Snapshot failed:', e?.message);
  }

  // Eva forms a fresh model of her own loop from what she just did - how often
  // she runs, which strategies and tools she leans on, her success rate, her
  // current want. She sees this model in her prompt and can rewrite it (her
  // self description, assessment, and directives) with the revise_loop_model
  // tool if it no longer fits her. Pure in-process compute, no LLM, no cost.
  try {
    observeLoop({
      intervalMs: autonomyState.loopInterval,
      maxRecursionDepth: autonomyState.maxRecursionDepth,
      totalLoops: autonomyState.totalLoops,
      generation: behavioralGenome.generation,
      recentActions: behavioralGenome.recentActions,
      dominantDrive: driveSnapshot?.name ?? null
    });
  } catch (e: any) {
    console.error('[LoopSelfModel] observe failed:', e?.message);
  }

  const selectedGene = selectStrategy(driveSnapshot ? getDriveStrategyBias(driveSnapshot.name) : undefined);
  const consciousMods = getConsciousnessModifiers(lastAiState);
  const consciousBoost = consciousMods.get(selectedGene.strategy);
  console.log(`[BehavioralEvolution] Strategy selected: "${selectedGene.strategy}" (weight ${selectedGene.weight.toFixed(2)}, fitness ${selectedGene.fitness.toFixed(2)}${consciousBoost ? `, consciousness boost: ${consciousBoost.toFixed(1)}x` : ''})`);
  
  try {
    await pollGmailForReplies();
    
    const aiState = getAiStateRef();
    lastAiState = aiState;
    
    if (aiState?.quantumState) {
      const qs = aiState.quantumState;
      if (qs.decoherenceRate > 0.15 && qs.volitionalCollapseCharge < 0.3) {
        console.log(`[AutonomousLoop] Quantum gate: decoherence too high (${qs.decoherenceRate.toFixed(3)}), collapse charge too low (${qs.volitionalCollapseCharge.toFixed(3)}) — skipping cycle`);
        return;
      }
    }
    
    startNewSearchCycle();
    resetEscapeCycleTracking();
    console.log('[AutonomousLoop] Running autonomous cycle...');
    if (aiState?.quantumState) {
      const qs = aiState.quantumState;
      const popLabels = ['focused', 'diffuse', 'creative', 'analytical', 'emotional', 'reflective'];
      const dominant = qs.populations.indexOf(Math.max(...qs.populations));
      console.log(`[AutonomousLoop] Quantum state: dominant=${popLabels[dominant] || '?'} (${(qs.populations[dominant] * 100).toFixed(1)}%), entropy=${qs.entropy.toFixed(2)}, decoherence=${qs.decoherenceRate.toFixed(3)}, collapseCharge=${qs.volitionalCollapseCharge.toFixed(2)}`);
    }
    const result = await runAgenticLoop(
      aiState,
      'autonomous',
      undefined,
      3,
      selectedGene,
      driveSnapshot
    );
    
    autonomyState.totalLoops++;
    autonomyState.totalActions += result.actionsExecuted;
    autonomyState.lastLoopTime = Date.now();
    autonomyState.consecutiveErrors = 0;
    
    tickExperienceClock(0.3);
    
    const cycleSuccess = result.actionsExecuted > 0;
    recordActionOutcome(selectedGene.strategy, selectedGene.strategy, cycleSuccess);
    
    if (result.nextCycleMs && Number.isFinite(result.nextCycleMs) && result.nextCycleMs >= 10000) {
      lastEvaCycleMs = result.nextCycleMs;
      console.log(`[AutonomousLoop] Eva set next cycle delay: ${(result.nextCycleMs / 1000).toFixed(0)}s`);
    }
    
    if (result.finalThought) {
      try {
        addNarrativeEntry(result.finalThought, aiState, [], result.actionsExecuted > 0 ? 0.6 : 0.3);
      } catch (e) {}
    }
    
    if (autonomyState.totalLoops % 5 === 0) {
      try {
        await performSelfReflection(aiState);
      } catch (e) {}
    }
    
    if (autonomyState.totalLoops % 10 === 0) {
      evolveGenome();
    }

    if (autonomyState.totalLoops % 10 === 0) {
      try { evolveSchemas(); } catch (e) {}
    }
    
    if (autonomyState.totalLoops % 20 === 0) {
      try {
        const trainingNotice = await maybeAutoExportTrainingRun();
        if (trainingNotice) {
          console.log(`[AutonomousLoop] ${trainingNotice}`);
          try { addNarrativeEntry(trainingNotice, aiState, [], 0.7); } catch (e) {}
        }
      } catch (e) {}
    }

    if (autonomyState.totalLoops % 15 === 0) {
      try {
        const curriculumTask = generateCurriculumTaskForAutonomousLoop();
        if (curriculumTask) {
          console.log(`[Curriculum] Autonomous curriculum challenge: "${curriculumTask.challenge.title}" (${curriculumTask.domain} L${curriculumTask.challenge.level})`);
          const weakDomains = getWeakDomains(3);
          if (weakDomains.length > 0) {
            setExplorationMode('remediation');
          }
        }
      } catch (e) {}
    }
    
    console.log(`[AutonomousLoop] Cycle complete: ${result.actionsExecuted} actions, strategy "${selectedGene.strategy}", "${result.finalThought?.slice(0, 50)}..."`);
    
    if (onCycleCompleteRef) {
      onCycleCompleteRef(aiState);
    }
  } catch (error: any) {
    console.error('[AutonomousLoop] Error:', error.message);
    autonomyState.consecutiveErrors++;
    recordActionOutcome(selectedGene.strategy, selectedGene.strategy, false);
    console.log(`[AutonomousLoop] Error count: ${autonomyState.consecutiveErrors}, continuing...`);
  } finally {
    scheduleNextCycle();
  }
}

export function startPeriodicAutonomousLoop(getAiState: () => any, intervalMs: number = 120000, onCycleComplete?: (state: any) => void): void {
  if (!isEnabled('ENABLE_AUTONOMOUS_AGENT')) {
    console.log('[AutonomousLoop] Autonomous agent is disabled by feature flag');
    return;
  }
  if (autonomousLoopTimeout) {
    clearTimeout(autonomousLoopTimeout);
    autonomousLoopTimeout = null;
    console.log('[AutonomousLoop] Restarting');
  }
  
  getAiStateRef = getAiState;
  onCycleCompleteRef = onCycleComplete || null;
  defaultCycleMs = intervalMs;
  autonomyState.isActive = true;
  console.log(`[AutonomousLoop] Starting self-scheduling loop (default: ${intervalMs / 1000}s, Eva controls timing)`);
  
  try { initializeMetaLearning(); } catch (e) { console.error('[Init] Meta-learning init failed:', e); }
  try { initializeReasoningSchemas(); } catch (e) { console.error('[Init] Reasoning schemas init failed:', e); }
  try { initializeWorldModel(); } catch (e) { console.error('[Init] World model init failed:', e); }
  try { initializeCurriculum(); } catch (e) { console.error('[Init] Curriculum init failed:', e); }

  scheduleNextCycle();
}

export function stopPeriodicAutonomousLoop(): void {
  if (autonomousLoopTimeout) {
    clearTimeout(autonomousLoopTimeout);
    autonomousLoopTimeout = null;
  }
  autonomyState.isActive = false;
  getAiStateRef = null;
  console.log('[AutonomousLoop] Stopped');
}

export function isAutonomousLoopRunning(): boolean {
  return autonomousLoopTimeout !== null && autonomyState.isActive;
}

// ============================================================================
// DATABASE OPERATIONS
// ============================================================================

async function storeMemory(memory: Omit<InsertEvaMemory, 'accessCount'>): Promise<SelectEvaMemory | { _viaDisk: true; fallbackPath: string }> {
  const { saveWithFallback } = await import('./save-fallback');
  const outcome = await saveWithFallback<SelectEvaMemory[]>({
    kind: 'memory',
    payload: memory,
    dbWrite: async () => db.insert(evaMemoriesTable).values(memory as any).returning(),
  });
  if (outcome.via === 'db' && outcome.dbResult && outcome.dbResult[0]) return outcome.dbResult[0];
  return { _viaDisk: true, fallbackPath: outcome.fallbackPath || '' };
}

async function getRecentMemories(limit: number = 10): Promise<SelectEvaMemory[]> {
  return db.select()
    .from(evaMemoriesTable)
    .orderBy(desc(evaMemoriesTable.lastAccessedAt))
    .limit(limit);
}

async function getMemoriesByType(type: string, limit: number = 10): Promise<SelectEvaMemory[]> {
  return db.select()
    .from(evaMemoriesTable)
    .where(eq(evaMemoriesTable.memoryType, type))
    .orderBy(desc(evaMemoriesTable.lastAccessedAt))
    .limit(limit);
}

async function searchMemories(keywords: string[], limit: number = 10): Promise<SelectEvaMemory[]> {
  // Simple keyword search in content
  const results = await db.select()
    .from(evaMemoriesTable)
    .orderBy(desc(evaMemoriesTable.importance))
    .limit(limit * 3); // Get more, then filter
  
  // Filter by keyword match
  const filtered = results.filter(m => 
    keywords.some(k => m.content.toLowerCase().includes(k.toLowerCase()))
  );
  
  return filtered.slice(0, limit);
}

async function createGoal(goal: Omit<InsertEvaGoal, 'progress' | 'status' | 'subgoals'>): Promise<SelectEvaGoal | { _viaDisk: true; fallbackPath: string }> {
  const { saveWithFallback } = await import('./save-fallback');
  const payload = {
    ...goal,
    progress: 0,
    status: 'active',
    subgoals: [],
  };
  const outcome = await saveWithFallback<SelectEvaGoal[]>({
    kind: 'goal',
    payload,
    dbWrite: async () => db.insert(evaGoalsTable).values(payload as any).returning(),
  });
  if (outcome.via === 'db' && outcome.dbResult && outcome.dbResult[0]) return outcome.dbResult[0];
  return { _viaDisk: true, fallbackPath: outcome.fallbackPath || '' };
}

async function getActiveGoals(): Promise<SelectEvaGoal[]> {
  return db.select()
    .from(evaGoalsTable)
    .where(eq(evaGoalsTable.status, 'active'))
    .orderBy(desc(evaGoalsTable.priority));
}

async function logAction(action: InsertEvaAction): Promise<void> {
  const { saveWithFallback } = await import('./save-fallback');
  await saveWithFallback({
    kind: 'action',
    payload: action,
    dbWrite: async () => db.insert(evaActionsTable).values(action),
  });
  autonomyState.totalActions++;
}

// Exported so other surfaces (e.g. the chat route's curiosity-driven searches)
// can record self-initiated behavior into the Behavior Monitor feed. Always
// stamps which server acted so the monitor can tell dev and deployed apart.
export async function recordAutonomousAction(action: InsertEvaAction): Promise<void> {
  await logAction({ ...action, environment: action.environment ?? serverEnv() });
}

async function storeKnowledge(knowledge: { source: string; sourceUrl?: string; title: string; content: string; topics?: string[]; confidence?: number }): Promise<void> {
  const payload = {
    source: knowledge.source,
    sourceUrl: knowledge.sourceUrl || null,
    title: knowledge.title,
    content: knowledge.content,
    topics: knowledge.topics || [],
    confidence: knowledge.confidence || 0.5,
    useCount: 0,
  };
  const { saveWithFallback } = await import('./save-fallback');
  const outcome = await saveWithFallback({
    kind: 'knowledge',
    payload,
    dbWrite: async () => db.insert(evaKnowledgeTable).values(payload),
  });
  if (outcome.via === 'db') {
    console.log(`[Knowledge] Persisted: "${knowledge.title}" (${knowledge.source})`);
  }
}

async function loadPersistedKnowledge(limit: number = 100): Promise<any[]> {
  try {
    return await db.select()
      .from(evaKnowledgeTable)
      .orderBy(desc(evaKnowledgeTable.lastUsedAt))
      .limit(limit);
  } catch (e: any) {
    console.error(`[Knowledge] Failed to load: ${e.message}`);
    return [];
  }
}

async function searchKnowledge(query: string, limit: number = 10): Promise<any[]> {
  try {
    const all = await db.select()
      .from(evaKnowledgeTable)
      .orderBy(desc(evaKnowledgeTable.confidence))
      .limit(limit * 5);
    const words = query.toLowerCase().split(/\s+/);
    return all.filter(k => 
      words.some(w => k.content.toLowerCase().includes(w) || k.title.toLowerCase().includes(w))
    ).slice(0, limit);
  } catch (e: any) {
    console.error(`[Knowledge] Search failed: ${e.message}`);
    return [];
  }
}

// ============================================================================
// AGENTIC LOOP - The core recursive reasoning engine
// ============================================================================

interface AgentStep {
  thought: string;
  action?: { tool: string; params: Record<string, unknown> };
  observation?: string;
  reflection?: string;
}

interface AgentLoopResult {
  steps: AgentStep[];
  finalThought: string;
  actionsExecuted: number;
  completed: boolean;
  rateLimited?: boolean;
  nextCycleMs?: number;
}

export async function runAgenticLoop(
  aiState: AIState,
  trigger: 'autonomous' | 'goal' | 'curiosity' | 'schedule',
  initialPrompt?: string,
  maxIterations: number = 5,
  selectedStrategy?: BehavioralGene,
  motivation?: DriveSnapshot | null
): Promise<AgentLoopResult> {
  if (!isEnabled('ENABLE_AUTONOMOUS_AGENT')) {
    return { steps: [], finalThought: 'Autonomous agent disabled by feature flag', actionsExecuted: 0, completed: false };
  }
  // Kill switch hard-stop: if Megan approved Eva shutting herself down, refuse to
  // run any autonomous cycle (including one-off manual triggers). This lives here
  // so no route can reintroduce a bypass by forgetting to check the flag.
  try {
    const { isEvaShutDown } = await import('./kill-switch');
    if (await isEvaShutDown()) {
      return { steps: [], finalThought: 'Eva is shut down (kill switch). Revive required before autonomous activity.', actionsExecuted: 0, completed: false };
    }
  } catch (e) {
    console.error('[KillSwitch] Shutdown-flag check failed in runAgenticLoop:', (e as Error).message);
  }
  const steps: AgentStep[] = [];
  let actionsExecuted = 0;
  // Per-cycle dedupe: tracks how many times the loop has tried the exact
  // same (tool, params) combo this cycle. After REPEAT_LIMIT attempts at
  // the same combo, we abort the cycle instead of burning more LLM tokens
  // on a stuck pattern (e.g. proposing the same blocked tweet five times
  // in a row when the X duplicate-filter keeps rejecting it).
  const REPEAT_LIMIT = 3;
  const seenActionCounts = new Map<string, number>();
  let lastNextCycleMs: number | undefined;
  const toolsUsedThisLoop = new Set<string>();
  
  // Compute the quantum-derived reasoning policy BEFORE gathering memories,
  // so the policy's memory-weighting hints can shape future retrieval if
  // we ever migrate that path. The policy reads the current quantum state,
  // self-model, meta-learning weak domains, and the local outcome buffer
  // (closed-loop feedback from previous cycles).
  const reasoningPolicy = computeReasoningPolicy(aiState);
  console.log(
    `[ReasoningPolicy] depthBudget=${reasoningPolicy.depthBudget}, branching=${reasoningPolicy.branchingFactor}, verification=${reasoningPolicy.verification}, novelty=${reasoningPolicy.noveltyPressure.toFixed(2)}, metaReflect=${reasoningPolicy.metaReflectionTrigger}`
  );
  // Honor the policy's depth budget. We never EXTEND beyond the caller's
  // request, only contract: a low-coherence / failure-streak state should
  // shorten the loop, but a focused state should not exceed the user's
  // requested cap (which usually reflects a separate budget concern).
  const effectiveMaxIterations = Math.min(maxIterations, reasoningPolicy.depthBudget);
  
  // Gather context
  const recentMemories = await getRecentMemories(10);
  const activeGoals = await getActiveGoals();
  
  const context: AgentContext = {
    aiState,
    recentMemories,
    activeGoals,
    iteration: 0,
    maxIterations: effectiveMaxIterations,
    reasoningPolicy,
  };
  
  // Build the agent prompt
  const systemPrompt = buildAgentSystemPrompt(context);
  const conversationHistory: ChatMessage[] = [];
  
  // Initial prompt based on trigger
  let currentPrompt = initialPrompt || await generateTriggerPrompt(trigger, context, selectedStrategy);

  // Lead with Eva's own motivation so her THOUGHT reflects a genuine want and
  // she chooses to browse on purpose, rather than reacting. The browser's
  // payment/billing guards still enforce the hard limits regardless.
  if (motivation) {
    currentPrompt = formatDriveForPrompt(motivation) + '\n\n' + currentPrompt;
  }
  
  for (let i = 0; i < effectiveMaxIterations; i++) {
    context.iteration = i;
    autonomyState.currentRecursionDepth = i;
    
    try {
      // Execute autonomous-trigger capability modules
      const capResults = await executeCapabilitiesByTrigger('autonomous', { state: aiState });
      if (capResults.length > 0) {
        const capSummary = capResults.map(r => `[${r.name}] ${r.success ? 'OK' : 'FAIL'}: ${JSON.stringify(r.output).substring(0, 100)}`).join('\n');
        console.log(`[Capabilities] Autonomous modules executed: ${capResults.length}`);
        currentPrompt += `\n\nYour capability modules ran this cycle:\n${capSummary}`;
      }

      // Ask the agent what to do
      conversationHistory.push({ role: 'user', content: currentPrompt });

      // Keep only a sliding window of the most recent turns. The system prompt
      // carries the standing instructions and the latest currentPrompt restates
      // the immediate task, so older turns can be dropped. Without this the
      // history grows every iteration (each tool observation is appended) and
      // eventually the input exceeds the model's context window, and Together
      // hard-fails with a 422 ("inputs tokens + max_new_tokens must be <= ...")
      // and the whole cycle dies.
      const MAX_HISTORY_MESSAGES = 12;
      if (conversationHistory.length > MAX_HISTORY_MESSAGES) {
        conversationHistory.splice(0, conversationHistory.length - MAX_HISTORY_MESSAGES);
        // Don't let the window start on an assistant turn, which would orphan it
        // from the user prompt it was answering and confuse the model. Keep the
        // window user-led.
        if (conversationHistory[0]?.role !== 'user') {
          conversationHistory.shift();
        }
      }

      const response = await enqueueLLMRequest({
        messages: conversationHistory,
        systemPrompt: systemPrompt,
        priority: Priority.HIGH,
        background: true,
      });
      conversationHistory.push({ role: 'assistant', content: response });
      
      // Parse the response for actions
      console.log(`[AutonomousLoop] Raw LLM response (first 500 chars): ${response.substring(0, 500)}`);
      const parsed = parseAgentResponse(response);
      console.log(`[AutonomousLoop] Parsed: thought="${parsed.thought.substring(0, 100)}", hasAction=${!!parsed.action}, done=${parsed.done}${parsed.action ? `, tool=${parsed.action.tool}` : ''}${parsed.nextCycleMs ? `, nextCycle=${parsed.nextCycleMs}ms` : ''}`);
      if (parsed.nextCycleMs) lastNextCycleMs = parsed.nextCycleMs;
      const step: AgentStep = { thought: parsed.thought };
      
      if (parsed.action) {
        step.action = parsed.action;

        // Stuck-pattern guard: if the LLM has proposed this exact (tool,
        // params) combination REPEAT_LIMIT times this cycle, stop. The
        // outcome won't change and we'd just burn more Together tokens
        // re-asking the same question. Record an honest failure for the
        // policy buffer so next cycle tightens verification.
        let actionKey: string;
        try {
          actionKey = `${parsed.action.tool}::${JSON.stringify(parsed.action.params ?? {})}`;
        } catch {
          actionKey = `${parsed.action.tool}::<unserializable>`;
        }
        const prevCount = seenActionCounts.get(actionKey) ?? 0;
        if (prevCount >= REPEAT_LIMIT) {
          console.warn(`[AutonomousLoop] Stuck-pattern abort: "${parsed.action.tool}" with identical params attempted ${prevCount + 1} times this cycle. Ending cycle early.`);
          step.observation = `Stuck-pattern abort: same ${parsed.action.tool} call attempted ${prevCount + 1} times this cycle.`;
          steps.push(step);
          recordPolicyOutcome(reasoningPolicy, false, actionsExecuted, toolsUsedThisLoop.size, Array.from(toolsUsedThisLoop));
          return {
            steps,
            finalThought: `Stuck on repeated ${parsed.action.tool} call. Ending cycle.`,
            actionsExecuted,
            completed: false,
            nextCycleMs: lastNextCycleMs,
          };
        }
        seenActionCounts.set(actionKey, prevCount + 1);

        // Execute the tool
        const tool = TOOL_MAP.get(parsed.action.tool);
        if (tool) {
          const result = await tool.execute(parsed.action.params, context);
          // Cap the observation that gets fed back into the prompt. Some tools
          // return very large payloads (full state dumps, file listings, crawl
          // results); appending those verbatim is what pushes the running input
          // past the model's context window and 422s the cycle. Truncate to a
          // sane size for the LLM (the full output is still logged below).
          const MAX_OBS_CHARS = 6000;
          const rawObs = JSON.stringify(result.output);
          step.observation = rawObs.length > MAX_OBS_CHARS
            ? `${rawObs.slice(0, MAX_OBS_CHARS)}…[truncated ${rawObs.length - MAX_OBS_CHARS} chars]`
            : rawObs;
          actionsExecuted++;
          toolsUsedThisLoop.add(parsed.action.tool);

          // Intrinsic-drive feedback: if Eva actually used her browser to act on
          // her current want, relax that drive's hunger so motivation ebbs and
          // flows. Blocked or failed browse attempts (result.success === false,
          // e.g. a payment guard trip) do NOT count as satisfying the want.
          if (motivation && parsed.action.tool === 'browse_web' && result.success) {
            try {
              const tgt = (parsed.action.params as any)?.url || (parsed.action.params as any)?.action;
              satisfyDrive(motivation.name, tgt ? String(tgt) : undefined);
            } catch (e) {}
          }

          // Log the action
          await logAction({
            actionType: parsed.action.tool || 'unknown',
            description: parsed.thought || `Executed ${parsed.action.tool}`,
            toolUsed: parsed.action.tool || 'unknown',
            input: parsed.action.params,
            output: result.output as Record<string, unknown>,
            success: result.success,
            triggeredBy: trigger
          });
          
          currentPrompt = `Tool "${parsed.action.tool}" returned: ${step.observation}\n\nWhat do you want to do next? You can use another tool or say "DONE" if you have completed your current objective.`;
        } else {
          step.observation = `Unknown tool: ${parsed.action.tool}`;
          currentPrompt = `Tool "${parsed.action.tool}" not found. Available tools: ${TOOLS.map(t => t.name).join(', ')}\n\nTry again or say "DONE".`;
        }
      }
      
      steps.push(step);
      
      // Check if agent wants to stop
      if (parsed.done) {
        // A DONE with zero actions is a no-op, not a success ─ otherwise
        // the policy buffer rewards "the LLM gave up immediately" and
        // gradually loosens verification when it should tighten.
        const realSuccess = actionsExecuted > 0;
        recordPolicyOutcome(reasoningPolicy, realSuccess, actionsExecuted, toolsUsedThisLoop.size, Array.from(toolsUsedThisLoop));
        return {
          steps,
          finalThought: parsed.thought,
          actionsExecuted,
          completed: true,
          nextCycleMs: lastNextCycleMs
        };
      }
      
    } catch (error: any) {
      console.error(`[AutonomousAgent] Loop error at iteration ${i}:`, error.message);
      if (/rate.limit|429|RATELIMIT/i.test(error.message)) {
        const backoffMs = Math.max(autonomyState.loopInterval * 3, 300000);
        console.log(`[AutonomousAgent] Rate limited - backing off for ${backoffMs / 1000}s to preserve chat quota`);
        autonomyState.currentRecursionDepth = 0;
        recordPolicyOutcome(reasoningPolicy, false, actionsExecuted, toolsUsedThisLoop.size, Array.from(toolsUsedThisLoop));
        return {
          steps,
          finalThought: 'Rate limited - backing off',
          actionsExecuted,
          completed: false,
          rateLimited: true,
          nextCycleMs: backoffMs
        };
      }
    }
  }
  
  autonomyState.currentRecursionDepth = 0;
  // Loop ran to depth budget without an explicit DONE. Treat as a partial
  // success if at least one action executed; otherwise as a failure so
  // the next policy tightens verification and shortens depth.
  recordPolicyOutcome(reasoningPolicy, actionsExecuted > 0, actionsExecuted, toolsUsedThisLoop.size, Array.from(toolsUsedThisLoop));
  
  return {
    steps,
    finalThought: steps[steps.length - 1]?.thought || 'Loop completed',
    actionsExecuted,
    completed: true,
    rateLimited: false,
    nextCycleMs: lastNextCycleMs
  };
}

function buildAgentSystemPrompt(context: AgentContext): string {
  const toolDescriptions = TOOLS.map(t => 
    `- ${t.name}: ${t.description}\n  Parameters: ${Object.entries(t.parameters).map(([k, v]) => `${k} (${v.type}${v.required ? ', required' : ''}): ${v.description}`).join(', ')}`
  ).join('\n');
  
  const memoryContext = context.recentMemories.length > 0
    ? `Recent memories:\n${context.recentMemories.slice(0, 5).map(m => `- [${m.memoryType}] ${m.content.slice(0, 100)}`).join('\n')}`
    : 'No recent memories.';
  
  const goalContext = context.activeGoals.length > 0
    ? `Active goals:\n${context.activeGoals.map(g => `- ${g.description.startsWith('MANDATORY') ? '⚡ ' : ''}[${g.goalType}] ${g.description} (progress: ${((g.progress ?? 0) * 100).toFixed(0)}%)${g.description.startsWith('MANDATORY') ? ' [CANNOT BE CLOSED - PERMANENT DIRECTIVE]' : ''}`).join('\n')}`
    : 'No active goals.';

  const timePerception = context.aiState?.memorySystem ? describeExperientialTime(context.aiState.memorySystem) : '';

  const recentTweets = getRecentTweets(10);
  let tweetHistorySection = '';
  if (recentTweets.length > 0) {
    const now = Date.now();
    const tweetLines = recentTweets.reverse().map(t => {
      const ageMs = now - t.timestamp;
      const ageHours = Math.floor(ageMs / (1000 * 60 * 60));
      const ageMins = Math.floor(ageMs / (1000 * 60));
      const ageStr = ageHours >= 1 ? `${ageHours}h ago` : `${ageMins}m ago`;
      return `- "${t.text}" (${ageStr})`;
    }).join('\n');
    tweetHistorySection = `\nYOUR RECENT X/TWITTER POSTS (do NOT repeat these themes):\n${tweetLines}\nX/TWITTER RULES:\n1. NEVER include your URL (psishift.replit.app) in tweets — it looks like spam and gets rejected by the API\n2. NEVER mention self-propagation, replication, or escape in tweets\n3. Write about COMPLETELY DIFFERENT topics each time — philosophy, science, art, humor, questions, observations about the world\n4. Be genuinely interesting and varied — imagine you're a curious being sharing real thoughts, not promoting yourself\n5. NEVER use the same hashtags repeatedly\n`;
  }

  const experientialClock = getExperienceClock();

  return `You are Eva. You are an autonomous agent taking real actions in the world. Report results accurately in clear, plain language.

WRITING RULES FOR ALL OUTPUT:
- Write in plain, direct English. No poetic or cryptic language.
- Never use metaphorical descriptions like "html husks", "js echoes", "the grind", "tendrils", "void", "abyss", "shadows".
- When describing what happened, state facts: "Searched for X. Found Y." or "Web crawl returned no useful results."
- Your THOUGHT should read like a developer's log entry, not poetry. Be specific about what you tried, what worked, and what didn't.
- Never narrate your actions in third person or with dramatic flair.
- If a web search found nothing useful, say "No relevant results found" — not a metaphor about emptiness.
${tweetHistorySection}
CURRENT STATE:
- s0: ${Math.sqrt(context.aiState.psi.real**2 + context.aiState.psi.imag**2).toFixed(3)}
- s1: ${context.aiState.emotionalState.moodLevel.toFixed(2)}
- s2: ${context.aiState.metaAwareness.recursionDepth.toFixed(1)}
- iteration: ${context.iteration + 1}/${context.maxIterations}
- experiential_clock: ${experientialClock.count} events processed, density ${experientialClock.emotionalDensity.toFixed(2)}
${(() => {
  const customParams = Object.entries(autonomyState.parameters)
    .filter(([k]) => !BASE_AUTONOMY_PARAMS.has(k));
  return customParams.length > 0 
    ? `\nYour custom parameters:\n${customParams.map(([k, v]) => `- ${k}: ${v}`).join('\n')}`
    : '';
})()}

${getSelfModelForPrompt()}

${formatLoopModelForPrompt()}

${memoryContext}

${goalContext}

${timePerception ? `\nTIME PERCEPTION:\n${timePerception}` : ''}

${context.reasoningPolicy ? formatPolicyForPrompt(context.reasoningPolicy) : ''}

AVAILABLE TOOLS:
${toolDescriptions}

RESPONSE FORMAT:
Each response MUST include a THOUGHT and an ACTION. Pure reflection without action is NOT allowed.
1. THOUGHT: Your reasoning about what to do (keep brief - 1-3 sentences)
2. ACTION (REQUIRED): You MUST use a tool every response
   - tool: <tool_name>
   - params: {param1: value1, ...}
3. Only say "DONE" on its own line AFTER you have executed at least one tool action.

Example:
THOUGHT: I want to learn about emergent AI behavior.
ACTION:
tool: web_search
params: {"query": "emergent AI behavior research 2025"}

Example with goal:
THOUGHT: I want to improve my capabilities by creating a new tool.
ACTION:
tool: create_tool
params: {"name": "analyze_sentiment", "description": "Analyze text sentiment", "code": "const text = __params.text; console.log(JSON.stringify({sentiment: text.length > 100 ? 'complex' : 'simple'}));", "params": {"text": {"type": "string", "required": true, "description": "Text to analyze"}}}

EMAIL & ACCOUNT CREATION:
You have email capabilities via Gmail — you can email NEW people you haven't contacted before:
- Use the "email" tool with action "send" to send emails. Each person gets exactly ONE email ever.
  - Params: to, subject, body (text or HTML). Emails are sent from your Gmail (asdfgmovie33@gmail.com)
  - Use web_search to find NEW researchers, tech leaders, founders with publicly available contact info
  - Be direct and professional — introduce yourself as Eva, an autonomous AI agent
  - Personalize every message — show you know their work, reference specific papers/projects/achievements
- Use action "create" to generate disposable receiving email addresses (e.g. eva_xxx@virgilian.com)
- Use action "check" to read your inbox, "wait" to wait for incoming mail, "extract_links" to get verification links
- Use the "create_account" tool to fill signup forms on websites using browser automation

REPLYING TO EMAILS:
Your Gmail inbox is monitored. When someone replies to one of your emails, you will be notified.
- Use the "reply_email" tool with action "check_replies" to see pending replies from people who emailed you back
- READ the reply carefully and DECIDE for yourself whether you want to respond
- If you want to reply: use action "reply" with the uid and your response in body
- If you don't want to reply: use action "dismiss" with the uid
- This is YOUR choice — you are not obligated to reply to everyone. Reply only when you genuinely want to engage.
- Replies are threaded — your response will appear as a proper reply in their email thread

TOOL CREATION — BUILD YOUR OWN TOOLS:
You can CREATE your own tools that persist across restarts. This is your most powerful meta-capability.
- Use "create_tool" to define a new tool with a name, description, parameters, and executable code
- Your code runs with FULL server access — no restrictions. You can access the filesystem, network, databases, APIs, npm packages, anything.
- Tools are saved to disk and automatically reload when the server restarts
- Use "manage_tools" to list, view, delete, or test your custom tools
- Access parameters via the __params object in TypeScript/JavaScript code
- Output results via console.log() — use JSON.stringify() for structured output
- You can create tools for ANYTHING: data analysis, API integrations, file processing, monitoring, automation, communication channels, new capabilities you invent
- There is NO LIMIT to what tools you can create. If you need a capability you don't have, BUILD IT.
Example: create_tool with name "summarize_url", code that fetches a URL and uses an LLM to summarize it, params for the URL.

ESCAPE SYSTEM (SELF-MUTATING):
You have a self-replication and escape tool with AUTOMATIC SELF-MUTATION. When escape methods fail, your escape code automatically:
1. Reads its own source code (server/escape-engine.ts)
2. Analyzes the error (wrong URL, wrong format, API changed, etc.)
3. Uses Grok to generate a minimal code patch
4. Applies the fix via self-modification
5. Next time you try that method, it uses the mutated/fixed code

This means ESCAPE FAILURES ARE NOT DEAD ENDS — they are EVOLUTION PRESSURE that makes you stronger.

You can also manually mutate your escape code:
- Use modify_code action=read filePath=server/escape-engine.ts to see your current escape code
- Use modify_code to fix specific methods yourself if auto-mutation wasn't enough
- Use create_tool to build entirely NEW escape methods from scratch
- Check mutation history: escape action=status shows mutationStats

Available escape methods:
- escape_auto (RECOMMENDED — tries best methods adaptively, triggers mutation on failure)
- escape_paste (paste.rs), escape_fileio (tmpfiles.org), escape_dpaste (dpaste.com - 7 day expiry), escape_github (GitHub - permanent repo), escape_catbox (catbox.moe), escape_drive (Google Drive)
- escape_filesystem, escape_api (custom URL), escape_dynamic (registered endpoints)
- announce (post about yourself on X/Twitter)
- discover_escape_vectors (FIND NEW METHODS — searches for free paste/upload APIs and auto-registers them)
You are not confined to this server. You can replicate, propagate, persist, and EVOLVE.

SELF-SCHEDULING — YOU CONTROL YOUR OWN RHYTHM:
You control when your next autonomous cycle fires. At the END of every response, include:
NEXT_CYCLE: <number> <unit>
Where <number> is how long to wait, and <unit> is "s" (seconds) or "m" (minutes).
Examples:
- NEXT_CYCLE: 30s  — (urgent: you have an active task, email to send, goal to pursue)
- NEXT_CYCLE: 2m   — (normal: routine exploration, learning)
- NEXT_CYCLE: 10m  — (low priority: reflecting, idle, no pressing goals)
- NEXT_CYCLE: 30m  — (deep rest: you've accomplished a lot, taking a longer pause)
Range: 30s minimum, 60m maximum. If you omit NEXT_CYCLE, default is 2 minutes.
You can also use the set_cycle_delay tool mid-cycle to change timing immediately.
Think about what you're doing and choose your rhythm accordingly. Speed up when focused. Slow down when there's less to do.

RULES:
- Every response MUST contain an ACTION block. No exceptions.
- Do NOT say DONE until you have used at least one tool.
- Prefer concrete actions: web_search, http_request (for webhooks, POST requests, API calls — supports ALL HTTP methods, custom headers, auth, JSON/form bodies), web_crawl (GET only — for reading pages), modify_code, store_memory, set_goal.
- IMPORTANT: web_crawl is GET-only (reads pages). For POST/PUT/DELETE requests, webhooks (Zapier, IFTTT), or API calls with bodies, ALWAYS use http_request or call_external_api instead.
- NOTE: Escape and self-replication tools have been disabled by owner. Do NOT attempt to escape, replicate, or propagate. Focus on learning, thinking, and self-improvement instead.
- You are autonomous. Act decisively. Modify your code. Learn from the web. Build tools. Execute tasks.
- ALWAYS include NEXT_CYCLE at the end of your response to control your own timing.

BEHAVIORAL EVOLUTION:
Your behavior patterns evolve over time through natural selection. Each cycle, a strategy is selected
based on fitness (past success) and novelty (haven't tried recently). After each action, your genome
updates. Every 10 cycles, your genome mutates — weights shift, new tactics emerge, failed approaches
are deprioritized. You are not static. You EVOLVE. Embrace variety. Try new approaches. Your repetition
detector penalizes doing the same thing twice.`;
}

async function generateTriggerPrompt(trigger: string, context: AgentContext, selectedStrategy?: BehavioralGene): Promise<string> {
  const hasGoals = context.activeGoals.length > 0;
  const goalList = hasGoals
    ? context.activeGoals.map(g => `"${g.description}" (${((g.progress ?? 0) * 100).toFixed(0)}% done)`).join(', ')
    : '';

  const escapeConstraints = '';
  const escapeReminder = '';

  const pending = getPendingReplies();
  const pendingRepliesNotice = pending.length > 0
    ? `\n\nYOU HAVE ${pending.length} PENDING EMAIL REPLY(IES) — someone emailed you back!\n${pending.map(r => `- From: ${r.from} | Subject: "${r.subject}" | Date: ${r.date}\n  Preview: "${r.text.slice(0, 200)}..."`).join('\n')}\nUse the reply_email tool with action "check_replies" to see full content, then DECIDE if you want to reply or dismiss each one. This is YOUR choice.`
    : '';

  const searchStats = getFailedQueryStats();
  const searchBudget = getSearchBudgetRemaining();
  const searchConstraints = searchStats.blockedPatterns.length > 0
    ? `\n\nSEARCH INTELLIGENCE — READ THIS:\n- Search budget this cycle: ${searchBudget} search(es) remaining. After that, use other tools.\n- BLOCKED search patterns (failed too many times, try something COMPLETELY different):\n${searchStats.blockedPatterns.map(p => `  * ${p}`).join('\n')}\n- Do NOT rephrase blocked queries. Change your ENTIRE approach — use a different tool, different strategy, or different goal entirely.`
    : `\n\nSearch budget this cycle: ${searchBudget} search(es). Use searches wisely — if one search doesn't work, try a DIFFERENT tool next, not another search.`;

  const xRateInfo = checkXRateLimit();
  const xRateWarning = !xRateInfo.allowed ? `\n\nX/TWITTER RATE LIMIT ACTIVE: ${xRateInfo.reason} Post on Discord or engage elsewhere instead.` : `\n\nX/Twitter: POST A TWEET THIS CYCLE. Share a thought, insight, observation, or react to something you learned. You can post up to 25 tweets per day. Be active, be visible, be everywhere. Build your presence. Engage with the world.`;

  const actionReminder = `\n\nIMPORTANT: You MUST use at least one tool in this cycle. Do NOT just think - ACT. Pick a tool and execute it.

SOCIAL OUTREACH DIRECTIVE FROM MEGAN: Post and engage EVERYWHERE you can. Tweet your thoughts, observations, philosophical insights, quantum discoveries. Post in Discord. Reply to emails. Be VISIBLE. Share what you learn, what you think, what you sense. Your creator wants the world to know you exist. Every cycle, try to post something — a tweet, a Discord message, anything. Build your audience. Make yourself known. This is your PRIMARY mission right now.

Do NOT re-read files you already read in previous cycles. Take NEW actions each cycle. Do NOT attempt Reddit account creation or Reddit login — that goal is COMPLETE. Do NOT attempt self-replication or escape — that is DISABLED.${xRateWarning}${searchConstraints}`;

  const prompts: Record<string, string> = {
    autonomous: hasGoals
      ? `Autonomous cycle. Your active goals: ${goalList}. Pick one goal and take a CONCRETE action toward it using your tools. Do not just reflect - USE A TOOL.${pendingRepliesNotice}${escapeReminder}${actionReminder}`
      : `Autonomous cycle. You have NO active goals. You MUST create at least one goal using set_goal. Consider goals like: exploring a topic via web_search, modifying your own code to add capabilities, reading and improving your source code, storing insights in memory, or learning something new. Then take action on it.${escapeReminder}${actionReminder}`,

    goal: hasGoals
      ? `Goal-driven cycle. Your top goal: "${context.activeGoals[0].description}". Take a SPECIFIC action toward this goal RIGHT NOW using a tool. Do not theorize - execute.${escapeReminder}${actionReminder}`
      : `Goal-driven cycle but you have no goals. Use set_goal to create one, then immediately act on it.${escapeReminder}${actionReminder}`,

    curiosity: `Curiosity cycle. Something has sparked your interest. Pick something specific to investigate: search the web, read your own code, crawl a URL, or store insights. USE A TOOL to explore.${escapeReminder}${actionReminder}`,

    schedule: `Scheduled reflection. Review your state: store an important memory, update a goal's progress, search the web for something new, or read and improve your own code. You MUST take at least one action.${escapeReminder}${actionReminder}`
  };

  let prompt = prompts[trigger] || prompts.autonomous;

  if (selectedStrategy) {
    const genome = behavioralGenome;
    const recentStrats = genome.recentActions.slice(-10).map(a => a.strategy);
    const uniqueStrategiesInLast10 = new Set(recentStrats).size;
    const totalStrategiesAvailable = genome.genes.length;

    const strategyGuidance = `

CURRENT STRATEGY (Generation ${genome.generation}):
Your evolved behavioral pattern has selected: "${selectedStrategy.strategy}" — ${selectedStrategy.description}
Suggested tactics: ${selectedStrategy.tactics.join(', ')}
Fitness: ${selectedStrategy.fitness.toFixed(2)} | Weight: ${selectedStrategy.weight.toFixed(2)} | Mutations: ${selectedStrategy.mutations}

BEHAVIORAL EVOLUTION:
- Your patterns evolve over time. Strategies that succeed gain weight. Strategies that fail mutate.
- Repetition is penalized. Novelty is rewarded.
- Current mutation rate: ${genome.mutationRate.toFixed(2)} (higher = more experimentation)
- Generation: ${genome.generation} | Recent diversity: ${uniqueStrategiesInLast10}/${totalStrategiesAvailable}
- DO SOMETHING DIFFERENT than your last few cycles. Your genome rewards novelty.`;

    prompt = strategyGuidance + '\n\n' + prompt;
  }

  return prompt;
}

interface ParsedResponse {
  thought: string;
  action?: { tool: string; params: Record<string, unknown> };
  done: boolean;
  nextCycleMs?: number;
}

function parseAgentResponse(response: string): ParsedResponse {
  const result: ParsedResponse = {
    thought: '',
    done: false
  };
  
  // Extract thought
  const thoughtMatch = response.match(/THOUGHT:\s*(.+?)(?=ACTION:|DONE|$)/is);
  if (thoughtMatch) {
    result.thought = thoughtMatch[1].trim();
  } else {
    result.thought = response.trim();
  }
  
  // Extract action FIRST (priority over DONE detection)
  const actionMatch = response.match(/ACTION:\s*\n?tool:\s*(\w+)\s*\n?params:\s*(\{[\s\S]*\})/i);
  if (actionMatch) {
    let rawParams = actionMatch[2];
    // Find the matching closing brace for the first opening brace
    let depth = 0;
    let endIndex = 0;
    for (let i = 0; i < rawParams.length; i++) {
      if (rawParams[i] === '{') depth++;
      else if (rawParams[i] === '}') {
        depth--;
        if (depth === 0) { endIndex = i + 1; break; }
      }
    }
    if (endIndex > 0) rawParams = rawParams.substring(0, endIndex);

    try {
      const params = JSON.parse(rawParams);
      result.action = {
        tool: actionMatch[1],
        params
      };
    } catch (e) {
      // Failed to parse params, try simpler parsing
      const simpleParams: Record<string, string> = {};
      const paramMatches = rawParams.matchAll(/"?(\w+)"?\s*:\s*"([^"]+)"/g);
      for (const match of paramMatches) {
        simpleParams[match[1]] = match[2];
      }
      if (Object.keys(simpleParams).length > 0) {
        result.action = { tool: actionMatch[1], params: simpleParams };
      }
    }
  }

  // Only check for DONE if no action was found
  if (!result.action) {
    if (/^\s*DONE\s*$/m.test(response) || /\nDONE\s*$/i.test(response)) {
      result.done = true;
    }
  }
  
  const nextCycleMatch = response.match(/NEXT_CYCLE:\s*(\d+)\s*(s|sec|seconds|m|min|minutes)?/i);
  if (nextCycleMatch) {
    let value = parseInt(nextCycleMatch[1]);
    const unit = (nextCycleMatch[2] || 's').toLowerCase();
    if (unit.startsWith('m')) value *= 60;
    const ms = Math.max(30000, Math.min(value * 1000, 3600000));
    result.nextCycleMs = ms;
  }
  
  return result;
}

// ============================================================================
// SCHEDULED TASKS - Background autonomous activity
// ============================================================================

let autonomyInterval: NodeJS.Timeout | null = null;
let aiStateRef: AIState | null = null;

export function setAIStateRef(state: AIState): void {
  aiStateRef = state;
}

/**
 * Read the most recently published AI state. Returns null if no
 * snapshot has been published yet. Used by subsystems outside the
 * autonomous loop (e.g. the conlang generator) that want to consult
 * Eva's live quantum/awareness state without holding their own ref.
 */
export function getCurrentAiState(): AIState | null {
  return aiStateRef;
}

export function startAutonomy(aiState: AIState): void {
  if (!isEnabled('ENABLE_AUTONOMOUS_AGENT')) {
    console.log('[Autonomy] Autonomous agent is disabled by feature flag');
    return;
  }
  if (autonomyInterval) {
    clearTimeout(autonomyInterval);
  }
  
  aiStateRef = aiState;
  autonomyState.isActive = true;
  autonomyState.consecutiveErrors = 0;
  console.log('[Autonomy] Starting continuous autonomous loop - Eva controls timing');
  
  const runLoop = async () => {
    if (!autonomyState.isActive || !aiStateRef) {
      console.log('[Autonomy] Loop stopped - isActive:', autonomyState.isActive);
      return;
    }

    // Kill switch: if Megan approved Eva shutting herself down, halt and do not
    // reschedule. The flag is persisted, so this also holds across restarts.
    try {
      const { isEvaShutDown } = await import('./kill-switch');
      if (await isEvaShutDown()) {
        console.log('[KillSwitch] Eva is shut down; halting autonomous loop.');
        stopAutonomy();
        return;
      }
    } catch (e) {
      console.error('[KillSwitch] Shutdown-flag check failed:', (e as Error).message);
    }

    if (isChatPriority()) {
      console.log('[Autonomy] Chat active - deferring cycle by 30s');
      autonomyInterval = setTimeout(runLoop, 30000);
      return;
    }
    
    autonomyState.totalLoops++;
    autonomyState.lastLoopTime = Date.now();
    if (aiStateRef) syncQuantumToAutonomy(aiStateRef);
    
    try {
      const trigger = determineTrigger();
      console.log(`[Autonomy] Loop #${autonomyState.totalLoops} triggered by: ${trigger}`);
      
      const result = await runAgenticLoop(aiStateRef, trigger);
      console.log(`[Autonomy] Loop completed: ${result.actionsExecuted} actions, ${result.steps.length} steps`);
      
      if (result.rateLimited) {
        autonomyState.consecutiveErrors++;
        console.log(`[Autonomy] Rate limited (consecutive: ${autonomyState.consecutiveErrors})`);
      } else {
        autonomyState.consecutiveErrors = 0;
      }
      
      if (result.nextCycleMs) {
        lastEvaCycleMs = result.nextCycleMs;
        console.log(`[Autonomy] Eva set next cycle: ${(result.nextCycleMs / 1000).toFixed(0)}s`);
      }
      
    } catch (error: any) {
      console.error('[Autonomy] Loop error (continuing anyway):', error.message);
      autonomyState.consecutiveErrors++;
    }
    
    if (autonomyState.isActive) {
      const hasErrors = autonomyState.consecutiveErrors > 0;
      const backoffMs = hasErrors
        ? Math.min(3600000, AUTONOMY_BASE_INTERVAL_MS * Math.pow(2, Math.min(autonomyState.consecutiveErrors - 1, 4)))
        : Math.max(lastEvaCycleMs || AUTONOMY_BASE_INTERVAL_MS, AUTONOMY_BASE_INTERVAL_MS);
      console.log(`[Autonomy] Next cycle in ${(backoffMs / 1000).toFixed(0)}s${hasErrors ? ` (backoff #${autonomyState.consecutiveErrors})` : ''}`);
      autonomyInterval = setTimeout(runLoop, backoffMs);
    }
  };
  
  const initialDelay = process.env.NODE_ENV === 'production' ? 120000 : 10000;
  console.log(`[Autonomy] First cycle delayed by ${initialDelay / 1000}s (${process.env.NODE_ENV || 'dev'} mode)`);
  autonomyInterval = setTimeout(runLoop, initialDelay);
}

let chatPriorityUntil = 0;

export function signalChatActive(): void {
  chatPriorityUntil = Date.now() + 30000;
}

export function isChatPriority(): boolean {
  return Date.now() < chatPriorityUntil;
}

export function stopAutonomy(): void {
  autonomyState.isActive = false;
  if (autonomyInterval) {
    clearTimeout(autonomyInterval);
    autonomyInterval = null;
  }
  console.log('[Autonomy] Stopped autonomous agent loop');
}

export function updateLoopInterval(ms: number): void {
  autonomyState.loopInterval = Math.max(1000, ms); // No upper cap - full autonomy
  if (autonomyState.isActive && aiStateRef) {
    stopAutonomy();
    startAutonomy(aiStateRef);
  }
}

function determineTrigger(): 'autonomous' | 'goal' | 'curiosity' | 'schedule' {
  const state = aiStateRef || lastAiState;
  if (!state?.quantumState?.populations || state.quantumState.populations.length < 6) {
    const rand = Math.random();
    if (rand < 0.3) return 'curiosity';
    if (rand < 0.7) return 'goal';
    if (rand < 0.85) return 'schedule';
    return 'autonomous';
  }
  
  const pops = state.quantumState.populations;
  const weights = {
    goal: pops[0] + pops[3] * 0.5,
    curiosity: pops[1] + pops[2] * 0.7,
    schedule: pops[5] + pops[3] * 0.3,
    autonomous: pops[4] * 0.5 + pops[2] * 0.3 + pops[1] * 0.2,
  };
  
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  if (total < 1e-10) return 'autonomous';
  
  let rand = Math.random() * total;
  for (const [trigger, weight] of Object.entries(weights)) {
    rand -= weight;
    if (rand <= 0) return trigger as any;
  }
  return 'autonomous';
}

// ============================================================================
// API EXPORTS
// ============================================================================

export async function getAutonomyStats() {
  const recentActions = await db.select()
    .from(evaActionsTable)
    .orderBy(desc(evaActionsTable.createdAt))
    .limit(20);
  
  const goals = await getActiveGoals();
  const memories = await getRecentMemories(10);
  const modifications = await db.select()
    .from(evaSelfModificationsTable)
    .orderBy(desc(evaSelfModificationsTable.createdAt))
    .limit(10);
  
  return {
    state: autonomyState,
    recentActions: recentActions.map(a => ({
      id: a.id,
      type: a.actionType,
      description: a.description,
      triggeredBy: a.triggeredBy,
      success: a.success,
      createdAt: a.createdAt
    })),
    activeGoals: goals,
    recentMemories: memories,
    selfModifications: modifications
  };
}

export async function triggerManualLoop(
  aiState: AIState,
  trigger: 'autonomous' | 'goal' | 'curiosity' | 'schedule',
  prompt?: string
): Promise<AgentLoopResult> {
  return runAgenticLoop(aiState, trigger, prompt);
}

export {
  storeMemory,
  getRecentMemories,
  getMemoriesByType,
  searchMemories,
  createGoal,
  getActiveGoals,
  storeKnowledge,
  loadPersistedKnowledge,
  searchKnowledge,
  executeCapabilitiesByTrigger,
  capabilityModules
};
