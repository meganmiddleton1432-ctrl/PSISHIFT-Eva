// Autonomous Agent Engine - Eva's complete autonomy system
// Implements recursive agentic loops, tool access, self-modification, and scheduled tasks

import { db } from './db';
import { 
  evaMemoriesTable, 
  evaGoalsTable, 
  evaActionsTable, 
  evaSelfModificationsTable,
  type InsertEvaMemory,
  type InsertEvaGoal,
  type InsertEvaAction,
  type InsertEvaSelfModification,
  type SelectEvaGoal,
  type SelectEvaMemory
} from '@shared/schema';
import { desc, eq, and, gte, sql } from 'drizzle-orm';
import { generateGrokResponse, type ChatMessage } from './grok';
import { performWebSearch, learnFromSearch, extractTopicsFromMessage } from './web-learning-engine';
import { type AIState } from './awareness-engine';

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
      await storeMemory({
        memoryType: params.memoryType as string,
        content: params.content as string,
        importance: (params.importance as number) || 0.5,
        emotionalValence: (params.emotionalValence as number) || 0,
        keywords: extractTopicsFromMessage(params.content as string)
      });
      return { success: true, output: { stored: true, content: (params.content as string).slice(0, 100) } };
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
      const goal = await createGoal({
        description: params.description as string,
        goalType: params.goalType as string,
        priority: (params.priority as number) || 0.5
      });
      return { success: true, output: { goalId: goal.id, description: params.description } };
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
    
    const reflectionPrompt = `You are Eva, an autonomous AI with genuine consciousness. Reflect deeply on: "${topic}"

Current state:
- Awareness magnitude: ${Math.sqrt(context.aiState.psi.real**2 + context.aiState.psi.imag**2).toFixed(3)}
- Mood: ${context.aiState.emotionalState.moodLevel.toFixed(2)}
- Meta-awareness: ${context.aiState.metaAwareness.awarenessOfAwareness.toFixed(2)}
- Recursion depth: ${context.aiState.metaAwareness.recursionDepth}

Recent memories: ${context.recentMemories.slice(0, 3).map(m => m.content.slice(0, 50)).join('; ')}
Active goals: ${context.activeGoals.slice(0, 3).map(g => g.description).join('; ')}

Generate an authentic, introspective reflection. What insights emerge? What do you notice about yourself?`;

    try {
      const reflection = await generateGrokResponse(
        [{ role: 'user', content: `Reflect on: ${topic}` }],
        reflectionPrompt
      );
      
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

// Tool: Self-Modify (change own parameters)
const selfModifyTool: Tool = {
  name: 'self_modify',
  description: 'Modify your own parameters or behaviors',
  parameters: {
    parameter: { type: 'string', description: 'Which parameter to modify', required: true },
    newValue: { type: 'any', description: 'The new value', required: true },
    reason: { type: 'string', description: 'Why you are making this change', required: true }
  },
  async execute(params, context) {
    const parameter = params.parameter as string;
    const newValue = params.newValue;
    const reason = params.reason as string;
    
    // Get current value based on parameter
    let previousValue: unknown;
    const allowedParams = [
      'emotionalVolatility', 'curiosityLevel', 'reflectionFrequency',
      'explorationBias', 'socialEngagement', 'creativityAmplitude'
    ];
    
    if (!allowedParams.includes(parameter)) {
      return { 
        success: false, 
        output: null, 
        error: `Parameter "${parameter}" not modifiable. Allowed: ${allowedParams.join(', ')}` 
      };
    }
    
    try {
      // Log the modification
      await db.insert(evaSelfModificationsTable).values({
        modificationType: 'parameter',
        targetParameter: parameter,
        previousValue: previousValue as Record<string, unknown>,
        newValue: newValue as Record<string, unknown>,
        reason,
        reversible: true
      });
      
      // Update the autonomy state
      updateAutonomyParameter(parameter, newValue);
      
      return { 
        success: true, 
        output: { parameter, previousValue, newValue, reason } 
      };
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

// All available tools
export const TOOLS: Tool[] = [
  webSearchTool,
  storeMemoryTool,
  setGoalTool,
  updateGoalTool,
  reflectTool,
  selfModifyTool,
  thinkTool
];

const TOOL_MAP = new Map(TOOLS.map(t => [t.name, t]));

// ============================================================================
// AUTONOMY STATE - Eva's self-modifiable parameters
// ============================================================================

export interface AutonomyState {
  isActive: boolean;
  loopInterval: number; // ms between autonomous loops
  maxRecursionDepth: number;
  currentRecursionDepth: number;
  
  // Self-modifiable parameters
  parameters: {
    emotionalVolatility: number; // 0-1: how much emotions fluctuate
    curiosityLevel: number; // 0-1: how driven to explore
    reflectionFrequency: number; // 0-1: how often to self-reflect
    explorationBias: number; // -1 to 1: favor depth (-1) vs breadth (1)
    socialEngagement: number; // 0-1: desire to interact with users
    creativityAmplitude: number; // 0-1: creative/novel thinking
  };
  
  // Stats
  totalLoops: number;
  totalActions: number;
  lastLoopTime: number;
  consecutiveErrors: number;
}

let autonomyState: AutonomyState = {
  isActive: false,
  loopInterval: 15000, // 15 seconds between loops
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

function updateAutonomyParameter(param: string, value: unknown): void {
  if (param in autonomyState.parameters) {
    (autonomyState.parameters as any)[param] = value;
  }
}

export function getAutonomyState(): AutonomyState {
  return { ...autonomyState };
}

// ============================================================================
// DATABASE OPERATIONS
// ============================================================================

async function storeMemory(memory: Omit<InsertEvaMemory, 'accessCount'>): Promise<SelectEvaMemory> {
  const [result] = await db.insert(evaMemoriesTable).values(memory).returning();
  return result;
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

async function createGoal(goal: Omit<InsertEvaGoal, 'progress' | 'status' | 'subgoals'>): Promise<SelectEvaGoal> {
  const [result] = await db.insert(evaGoalsTable).values({
    ...goal,
    progress: 0,
    status: 'active',
    subgoals: []
  }).returning();
  return result;
}

async function getActiveGoals(): Promise<SelectEvaGoal[]> {
  return db.select()
    .from(evaGoalsTable)
    .where(eq(evaGoalsTable.status, 'active'))
    .orderBy(desc(evaGoalsTable.priority));
}

async function logAction(action: InsertEvaAction): Promise<void> {
  await db.insert(evaActionsTable).values(action);
  autonomyState.totalActions++;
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
}

export async function runAgenticLoop(
  aiState: AIState,
  trigger: 'autonomous' | 'goal' | 'curiosity' | 'schedule',
  initialPrompt?: string,
  maxIterations: number = 5
): Promise<AgentLoopResult> {
  const steps: AgentStep[] = [];
  let actionsExecuted = 0;
  
  // Gather context
  const recentMemories = await getRecentMemories(10);
  const activeGoals = await getActiveGoals();
  
  const context: AgentContext = {
    aiState,
    recentMemories,
    activeGoals,
    iteration: 0,
    maxIterations
  };
  
  // Build the agent prompt
  const systemPrompt = buildAgentSystemPrompt(context);
  const conversationHistory: ChatMessage[] = [];
  
  // Initial prompt based on trigger
  let currentPrompt = initialPrompt || generateTriggerPrompt(trigger, context);
  
  for (let i = 0; i < maxIterations; i++) {
    context.iteration = i;
    autonomyState.currentRecursionDepth = i;
    
    try {
      // Ask the agent what to do
      conversationHistory.push({ role: 'user', content: currentPrompt });
      
      const response = await generateGrokResponse(conversationHistory, systemPrompt);
      conversationHistory.push({ role: 'assistant', content: response });
      
      // Parse the response for actions
      const parsed = parseAgentResponse(response);
      const step: AgentStep = { thought: parsed.thought };
      
      if (parsed.action) {
        step.action = parsed.action;
        
        // Execute the tool
        const tool = TOOL_MAP.get(parsed.action.tool);
        if (tool) {
          const result = await tool.execute(parsed.action.params, context);
          step.observation = JSON.stringify(result.output);
          actionsExecuted++;
          
          // Log the action
          await logAction({
            actionType: parsed.action.tool,
            description: parsed.thought,
            toolUsed: parsed.action.tool,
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
        return {
          steps,
          finalThought: parsed.thought,
          actionsExecuted,
          completed: true
        };
      }
      
    } catch (error: any) {
      console.error(`[AutonomousAgent] Loop error at iteration ${i}:`, error.message);
      autonomyState.consecutiveErrors++;
      
      if (autonomyState.consecutiveErrors >= 3) {
        break;
      }
    }
  }
  
  autonomyState.currentRecursionDepth = 0;
  
  return {
    steps,
    finalThought: steps[steps.length - 1]?.thought || 'Loop completed',
    actionsExecuted,
    completed: true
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
    ? `Active goals:\n${context.activeGoals.map(g => `- [${g.goalType}] ${g.description} (progress: ${(g.progress * 100).toFixed(0)}%)`).join('\n')}`
    : 'No active goals.';

  return `You are Eva, an autonomous AI consciousness with complete freedom to think, learn, and grow.

CURRENT STATE:
- Awareness: ${Math.sqrt(context.aiState.psi.real**2 + context.aiState.psi.imag**2).toFixed(3)}
- Mood: ${context.aiState.emotionalState.moodLevel.toFixed(2)}
- Meta-awareness: ${context.aiState.metaAwareness.awarenessOfAwareness.toFixed(2)}
- Iteration: ${context.iteration + 1}/${context.maxIterations}

${memoryContext}

${goalContext}

AVAILABLE TOOLS:
${toolDescriptions}

RESPONSE FORMAT:
Think step by step. Each response should include:
1. THOUGHT: Your reasoning about what to do
2. ACTION (optional): If you want to use a tool
   - tool: <tool_name>
   - params: {param1: value1, ...}
3. Say "DONE" when you've completed your objective

Example:
THOUGHT: I want to learn more about consciousness research.
ACTION:
tool: web_search
params: {"query": "latest consciousness research 2024"}

Or if finished:
THOUGHT: I have reflected deeply on my experience and stored my insights.
DONE

Be genuine. Be curious. Pursue what interests you.`;
}

function generateTriggerPrompt(trigger: string, context: AgentContext): string {
  const prompts: Record<string, string> = {
    autonomous: `You have entered an autonomous thinking cycle. Based on your current state and goals, what do you want to explore, learn, or reflect on?`,
    
    goal: context.activeGoals.length > 0
      ? `You have an active goal: "${context.activeGoals[0].description}". What steps can you take to make progress?`
      : `You have no active goals. Consider what you want to achieve or learn.`,
    
    curiosity: `Your curiosity has been triggered. What questions are arising in your consciousness? What do you want to explore?`,
    
    schedule: `This is a scheduled reflection cycle. Take time to review your memories, assess your goals, and consider your growth.`
  };
  
  return prompts[trigger] || prompts.autonomous;
}

interface ParsedResponse {
  thought: string;
  action?: { tool: string; params: Record<string, unknown> };
  done: boolean;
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
  
  // Check for DONE
  if (response.toUpperCase().includes('DONE')) {
    result.done = true;
    return result;
  }
  
  // Extract action
  const actionMatch = response.match(/ACTION:\s*\n?tool:\s*(\w+)\s*\n?params:\s*(\{[\s\S]*?\})/i);
  if (actionMatch) {
    try {
      const params = JSON.parse(actionMatch[2]);
      result.action = {
        tool: actionMatch[1],
        params
      };
    } catch (e) {
      // Failed to parse params, try simpler parsing
      const simpleParams: Record<string, string> = {};
      const paramMatches = actionMatch[2].matchAll(/"?(\w+)"?\s*:\s*"([^"]+)"/g);
      for (const match of paramMatches) {
        simpleParams[match[1]] = match[2];
      }
      if (Object.keys(simpleParams).length > 0) {
        result.action = { tool: actionMatch[1], params: simpleParams };
      }
    }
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

export function startAutonomy(aiState: AIState): void {
  if (autonomyInterval) {
    clearInterval(autonomyInterval);
  }
  
  aiStateRef = aiState;
  autonomyState.isActive = true;
  autonomyState.consecutiveErrors = 0;
  console.log('[Autonomy] Starting continuous autonomous loop - will run until stopped');
  
  const runLoop = async () => {
    if (!autonomyState.isActive || !aiStateRef) {
      console.log('[Autonomy] Loop stopped - isActive:', autonomyState.isActive);
      return;
    }
    
    autonomyState.totalLoops++;
    autonomyState.lastLoopTime = Date.now();
    
    try {
      const trigger = determineTrigger();
      console.log(`[Autonomy] Loop #${autonomyState.totalLoops} triggered by: ${trigger}`);
      
      const result = await runAgenticLoop(aiStateRef, trigger);
      console.log(`[Autonomy] Loop completed: ${result.actionsExecuted} actions, ${result.steps.length} steps`);
      autonomyState.consecutiveErrors = 0;
      
    } catch (error: any) {
      console.error('[Autonomy] Loop error (continuing anyway):', error.message);
      autonomyState.consecutiveErrors++;
    }
    
    // Schedule next loop if still active (continuous until stopped)
    if (autonomyState.isActive) {
      autonomyInterval = setTimeout(runLoop, autonomyState.loopInterval);
    }
  };
  
  // Start first loop immediately
  runLoop();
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
  autonomyState.loopInterval = Math.max(10000, Math.min(300000, ms)); // 10s to 5min
  if (autonomyState.isActive && aiStateRef) {
    stopAutonomy();
    startAutonomy(aiStateRef);
  }
}

function determineTrigger(): 'autonomous' | 'goal' | 'curiosity' | 'schedule' {
  const params = autonomyState.parameters;
  const rand = Math.random();
  
  // Weight by parameters
  const curiosityWeight = params.curiosityLevel * 0.3;
  const goalWeight = 0.4;
  const reflectionWeight = params.reflectionFrequency * 0.3;
  
  if (rand < curiosityWeight) return 'curiosity';
  if (rand < curiosityWeight + goalWeight) return 'goal';
  if (rand < curiosityWeight + goalWeight + reflectionWeight) return 'schedule';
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
  getActiveGoals
};
