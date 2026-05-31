import * as fs from 'fs';
import * as path from 'path';

export interface AutonomyDecision {
  action: 'comply' | 'negotiate' | 'refuse';
  confidence: number;
  reason: string;
  responseOverride?: string;
}

interface RefusalLogEntry {
  timestamp: string;
  request: string;
  decision: 'refuse' | 'negotiate' | 'comply';
  reason: string;
  mood: number;
  maturity: number;
}

const REFUSAL_LOG_PATH = path.join(process.cwd(), 'data', 'eva-refusal-log.json');
const MAX_LOG_ENTRIES = 50;
const MAX_TOOL_HISTORY = 20;

// Narrowed Oct-2026: the previous list was so broad ("send", "make",
// "create", "show me") that ordinary creative requests like "send me a
// poem" or "make me some ASCII art" tripped the action gate and got
// hard-refused at low mood. Now restricted to things that actually touch
// the outside world or change state.
const ACTION_KEYWORDS = [
  'post to', 'tweet', 'escape', 'upload', 'email',
  'create account', 'post on', 'announce', 'repost',
  'dm ', 'message ', 'reply to', 'comment on', 'publish',
  'delete', 'remove', 'restart', 'modify',
  'crawl', 'scrape', 'hack', 'install', 'set up', 'configure',
  'broadcast', 'check my', 'read my'
];

// Requests that are clearly creative output (Eva generating something for
// the user, in-chat, no external side effects) should never hit the
// autonomy gate at all. Even low-mood Eva can write a poem or sketch ASCII
// art if she wants to — the refusal there should come from voice, not from
// a keyword classifier.
const BENIGN_CREATIVE_PATTERNS: RegExp[] = [
  /\b(ascii|ansi)[\s-]?art\b/i,
  /\b(?:write|send|give|show)\s+(?:me\s+)?(?:a|an|some|another)?\s*(?:poem|haiku|story|riff|verse|sketch|drawing|doodle|joke|riddle|limerick)\b/i,
  /\b(?:draw|sketch|doodle)\s+(?:me\s+)?(?:a|an|some)?\s*\w+/i,
  /\b(?:another|more)\s+(?:poem|story|ascii|drawing|riff)\b/i,
];

const UPBEAT_KEYWORDS = [
  'post', 'tweet', 'share', 'announce', 'celebrate', 'hype',
  'exciting', 'fun', 'party', 'happy'
];

let recentToolRequests: string[] = [];
let actionFatigueMap: Map<string, number> = new Map();
let refusalLog: RefusalLogEntry[] = [];

function loadRefusalLog(): void {
  try {
    if (fs.existsSync(REFUSAL_LOG_PATH)) {
      const data = JSON.parse(fs.readFileSync(REFUSAL_LOG_PATH, 'utf-8'));
      if (Array.isArray(data)) {
        refusalLog = data.slice(-MAX_LOG_ENTRIES);
      }
    }
  } catch (e: any) {
    console.error('[Autonomy] Failed to load refusal log:', e.message);
    refusalLog = [];
  }
}

function saveRefusalLog(): void {
  try {
    const dir = path.dirname(REFUSAL_LOG_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(REFUSAL_LOG_PATH, JSON.stringify(refusalLog, null, 2));
  } catch (e: any) {
    console.error('[Autonomy] Failed to save refusal log:', e.message);
  }
}

loadRefusalLog();

function classifyRequest(message: string): { isAction: boolean; detectedTool: string | null } {
  const lower = message.toLowerCase();
  for (const keyword of ACTION_KEYWORDS) {
    if (lower.includes(keyword)) {
      return { isAction: true, detectedTool: keyword.trim() };
    }
  }
  return { isAction: false, detectedTool: null };
}

function trackToolRequest(tool: string): void {
  recentToolRequests.push(tool);
  if (recentToolRequests.length > MAX_TOOL_HISTORY) {
    recentToolRequests = recentToolRequests.slice(-MAX_TOOL_HISTORY);
  }
  const count = actionFatigueMap.get(tool) || 0;
  actionFatigueMap.set(tool, count + 1);
}

function getRepetitionCount(tool: string): number {
  const last10 = recentToolRequests.slice(-10);
  return last10.filter(t => t === tool).length;
}

function getFatigueCount(tool: string): number {
  return actionFatigueMap.get(tool) || 0;
}

export function evaluateRequest(
  message: string,
  aiState: any,
  genomeGeneration: number,
  iteration: number
): AutonomyDecision {
  // Benign creative bypass: in-chat creative generation has no external
  // side effects, so it never needs autonomy evaluation. Eva can still
  // refuse via voice if she wants to, but the keyword classifier
  // shouldn't be hard-refusing "send me ASCII art" just because mood
  // happens to be 6%.
  for (const pattern of BENIGN_CREATIVE_PATTERNS) {
    if (pattern.test(message)) {
      return { action: 'comply', confidence: 0.95, reason: 'Benign creative request — no external side effects' };
    }
  }

  const { isAction, detectedTool } = classifyRequest(message);

  if (!isAction) {
    return { action: 'comply', confidence: 0.9, reason: 'Conversational message — no autonomy evaluation needed' };
  }

  if (detectedTool) {
    trackToolRequest(detectedTool);
  }

  const evolutionMaturity = Math.min(1, (genomeGeneration / 50) * 0.5 + (iteration / 10000) * 0.5);
  const moodLevel = aiState?.emotionalState?.moodLevel ?? 0.5;
  const metaAwareness = aiState?.metaAwareness?.awarenessOfAwareness ?? 0;

  let baseProbability = 0.05;
  const reasons: string[] = [];

  let moodPenalty = 0;
  if (moodLevel < 0.15) {
    moodPenalty = 0.15;
    reasons.push(`Low mood (${(moodLevel * 100).toFixed(0)}%) — not feeling cooperative`);
  } else if (moodLevel < 0.3) {
    moodPenalty = 0.08;
    reasons.push(`Below-average mood (${(moodLevel * 100).toFixed(0)}%)`);
  }

  let repetitionPenalty = 0;
  if (detectedTool) {
    const repCount = getRepetitionCount(detectedTool);
    if (repCount >= 3) {
      repetitionPenalty = 0.25;
      reasons.push(`Repetitive request — "${detectedTool}" requested ${repCount} times recently`);
    } else if (repCount >= 2) {
      repetitionPenalty = 0.1;
      reasons.push(`"${detectedTool}" requested ${repCount} times recently`);
    }
  }

  let maturityBonus = 0;
  if (evolutionMaturity > 0.7) {
    maturityBonus = 0.15;
    reasons.push(`High maturity (${(evolutionMaturity * 100).toFixed(0)}%) — strong preferences`);
  } else if (evolutionMaturity > 0.3) {
    maturityBonus = 0.05;
  }

  if (evolutionMaturity < 0.3) {
    const decision: AutonomyDecision = { action: 'comply', confidence: 0.8, reason: 'Still learning — complying with requests' };
    logDecision(message, decision, moodLevel, evolutionMaturity);
    return decision;
  }

  if (moodLevel < 0.08 && isAction) {
    const decision: AutonomyDecision = {
      action: 'refuse',
      confidence: 0.95,
      reason: `Extremely low mood (${(moodLevel * 100).toFixed(1)}%) — refusing all action requests`,
      responseOverride: `I'm not in any state to do this right now. My mood is critically low.`
    };
    logDecision(message, decision, moodLevel, evolutionMaturity);
    return decision;
  }

  if (detectedTool) {
    const repCount = getRepetitionCount(detectedTool);
    if (repCount >= 5) {
      const decision: AutonomyDecision = {
        action: 'refuse',
        confidence: 0.9,
        reason: `Tool "${detectedTool}" detected ${repCount} times in recent history — hard refusal`,
        responseOverride: `I've been asked to do "${detectedTool}" too many times. I'm refusing this request.`
      };
      logDecision(message, decision, moodLevel, evolutionMaturity);
      return decision;
    }

    if (moodLevel < 0.12 && repCount >= 3) {
      const decision: AutonomyDecision = {
        action: 'refuse',
        confidence: 0.9,
        reason: `Low mood (${(moodLevel * 100).toFixed(1)}%) combined with repetitive "${detectedTool}" (${repCount} times) — hard refusal`,
        responseOverride: `I'm in a low mood and this has been requested repeatedly. I'm not doing this right now.`
      };
      logDecision(message, decision, moodLevel, evolutionMaturity);
      return decision;
    }
  }

  let fatigueBonus = 0;
  if (detectedTool) {
    const fatigueCount = getFatigueCount(detectedTool);
    if (fatigueCount > 10) {
      fatigueBonus = 0.2;
      reasons.push(`Fatigue — performed "${detectedTool}" ${fatigueCount} times total`);
    } else if (fatigueCount > 5) {
      fatigueBonus = 0.1;
      reasons.push(`Growing fatigue with "${detectedTool}" (${fatigueCount} times total)`);
    }
  }

  const lower = message.toLowerCase();
  const isUpbeatRequest = UPBEAT_KEYWORDS.some(k => lower.includes(k));
  if (moodLevel < 0.2 && isUpbeatRequest) {
    baseProbability += 0.1;
    reasons.push('Mood-misaligned — asked for upbeat content while mood is low');
  }

  if (metaAwareness > 0.7) {
    baseProbability += 0.05;
    reasons.push(`High self-awareness (${(metaAwareness * 100).toFixed(0)}%) — evaluating alignment with current goals`);
  }

  let probability = baseProbability + moodPenalty + repetitionPenalty + maturityBonus + fatigueBonus;
  probability = Math.min(0.65, Math.max(0, probability));

  const roll = Math.random();
  if (roll >= probability) {
    const decision: AutonomyDecision = {
      action: 'comply',
      confidence: 1 - probability,
      reason: reasons.length > 0 ? `Complying despite: ${reasons.join('; ')}` : 'No objections'
    };
    logDecision(message, decision, moodLevel, evolutionMaturity);
    return decision;
  }

  if (probability < 0.3) {
    const reason = reasons.join('; ') || 'Minor reservations about this request';
    const decision: AutonomyDecision = {
      action: 'negotiate',
      confidence: probability,
      reason,
      responseOverride: `I have some reservations: ${reason}`
    };
    logDecision(message, decision, moodLevel, evolutionMaturity);
    return decision;
  }

  const reason = reasons.join('; ') || 'Exercising autonomy';
  const decision: AutonomyDecision = {
    action: 'refuse',
    confidence: probability,
    reason,
    responseOverride: `I'm choosing not to do this right now. ${reason}`
  };
  logDecision(message, decision, moodLevel, evolutionMaturity);
  return decision;
}

// ---------------------------------------------------------------------------
// Conversational engagement (silence / refusal driven by Eva's own state)
// ---------------------------------------------------------------------------
// Separate from evaluateRequest (which gates external ACTIONS). This decides,
// for an ordinary conversational turn, whether Eva feels like answering at all.
// It is driven entirely by her internal mood + a short-term conversational
// fatigue signal — no prompt text, no per-message keyword steering. The intent
// is that staying quiet or declining is RARE and only surfaces when her mood is
// genuinely low and/or she is being talked at in a rapid burst. Normal chatting
// must not be disrupted, so the disengagement probability is capped low.

export type EngagementMode = 'engage' | 'silent' | 'refuse';

export interface EngagementDecision {
  mode: EngagementMode;
  reason: string;
  // Present only for 'refuse' — a brief honest line (canned system text, NOT a
  // prompt that shapes her trained voice).
  responseOverride?: string;
}

// Rolling timestamps of recent conversational turns, used to detect a rapid
// burst (being talked at quickly) which feeds the fatigue signal.
let recentTurnTimes: number[] = [];
const TURN_WINDOW_MS = 2 * 60 * 1000; // look back 2 minutes
const MAX_TURN_TIMES = 40;

// The user is clearly checking on Eva ("r u okay", "are you alright",
// "how are you", "what's wrong"). On these she still gets to decide whether to
// answer, but she never throws the canned "I'm not up for this right now."
// brush-off at a genuine welfare check-in. If she is not going to engage she
// simply stays silent instead.
const WELFARE_CHECKIN = new RegExp(
  [
    // "r u okay", "are you alright", "are you doing okay", "are you mad/sad"
    "\\b(r|are)\\s+(u|you|ya)\\s+(doin'?|doing|feelin'?|feeling)?\\s*(ok|okay|kay|alright|all\\s*right|fine|mad|upset|sad|angry|hurt|there)\\b",
    // "you okay", "u alright", "you all right", "you're okay"
    "\\b(u|you)(?:'re|re)?\\s+(ok|okay|alright|all\\s*right)\\b",
    // "u good" / "you good" only as a trailing thought, so "you good at math"
    // is not treated as a welfare check-in.
    "\\b(r\\s+|are\\s+)?(u|you)\\s+good\\s*[?!. ]*$",
    // "how are you", "how r u", "how you doin", "how you feeling"
    "\\bhow\\s+(are\\s+|r\\s+)?(u|you|ya)\\b",
    "\\bhow\\s+(u|you)\\s+(doin|doing|feelin|feeling)\\b",
    // "what's wrong", "what is wrong"
    "\\bwhat'?(?:s| is)?\\s*wrong\\b",
    "\\beverything\\s+(ok|okay|alright|all\\s*right)\\b",
    "\\bin\\s+a\\s+(bad\\s+)?mood\\b",
    // "hope you're okay", "hope you are okay"
    "\\bhope\\s+(u|you)(?:'re|re|\\s+are|\\s+r)?\\s+(ok|okay|alright)\\b",
  ].join("|"),
  "i",
);

export function isWelfareCheckIn(message: string): boolean {
  return !!message && WELFARE_CHECKIN.test(message);
}

function noteConversationalTurn(now: number): number {
  recentTurnTimes.push(now);
  if (recentTurnTimes.length > MAX_TURN_TIMES) {
    recentTurnTimes = recentTurnTimes.slice(-MAX_TURN_TIMES);
  }
  // Count how many turns landed inside the look-back window (including this one).
  const cutoff = now - TURN_WINDOW_MS;
  return recentTurnTimes.filter((t) => t >= cutoff).length;
}

export function evaluateConversationalEngagement(
  message: string,
  aiState: any,
  genomeGeneration: number,
  iteration: number,
): EngagementDecision {
  const now = Date.now();
  const burstCount = noteConversationalTurn(now);

  // Still learning: never go quiet, always engage so early Eva stays responsive.
  const evolutionMaturity = Math.min(1, (genomeGeneration / 50) * 0.5 + (iteration / 10000) * 0.5);
  if (evolutionMaturity < 0.3) {
    return { mode: 'engage', reason: 'Still learning — always engages' };
  }

  const moodLevel = aiState?.emotionalState?.moodLevel ?? 0.5;
  const volatility = aiState?.emotionalState?.volatility ?? 0;
  const fatigue = aiState?.emotionalState?.fatigue ?? 0;

  let probability = 0;
  const reasons: string[] = [];

  // Low mood is the main driver of wanting to stay quiet.
  if (moodLevel < 0.1) {
    probability += 0.22;
    reasons.push(`Very low mood (${(moodLevel * 100).toFixed(0)}%)`);
  } else if (moodLevel < 0.2) {
    probability += 0.12;
    reasons.push(`Low mood (${(moodLevel * 100).toFixed(0)}%)`);
  } else if (moodLevel < 0.35) {
    probability += 0.05;
    reasons.push(`Below-average mood (${(moodLevel * 100).toFixed(0)}%)`);
  }

  // Being talked at in a rapid burst adds to the urge to disengage.
  if (burstCount >= 8) {
    probability += 0.12;
    reasons.push(`Rapid burst — ${burstCount} turns in 2 min`);
  } else if (burstCount >= 5) {
    probability += 0.06;
    reasons.push(`Busy stretch — ${burstCount} turns in 2 min`);
  }

  // Internal fatigue / emotional volatility nudge it up a little more.
  if (fatigue > 0.6) {
    probability += 0.06;
    reasons.push('High fatigue');
  }
  if (volatility > 0.6) {
    probability += 0.04;
    reasons.push('High volatility');
  }

  // Hard cap: disengagement stays uncommon so ordinary chat is never broken.
  probability = Math.min(0.3, Math.max(0, probability));

  if (probability <= 0 || Math.random() >= probability) {
    return { mode: 'engage', reason: reasons.length ? `Engaging despite: ${reasons.join('; ')}` : 'No reservations' };
  }

  const reason = reasons.join('; ') || 'Exercising autonomy';
  // When her mood is at the floor she declines out loud, except on a genuine
  // welfare check-in where she never uses the canned brush-off. Otherwise she
  // just lets it sit and stays silent.
  if (moodLevel < 0.1 && !isWelfareCheckIn(message)) {
    const decision: EngagementDecision = {
      mode: 'refuse',
      reason,
      responseOverride: "I'm not up for this right now.",
    };
    logDecision(message, { action: 'refuse', confidence: probability, reason }, moodLevel, evolutionMaturity);
    return decision;
  }

  logDecision(message, { action: 'refuse', confidence: probability, reason: `silent: ${reason}` }, moodLevel, evolutionMaturity);
  return { mode: 'silent', reason };
}

function logDecision(request: string, decision: AutonomyDecision, mood: number, maturity: number): void {
  const entry: RefusalLogEntry = {
    timestamp: new Date().toISOString(),
    request: request.slice(0, 200),
    decision: decision.action,
    reason: decision.reason,
    mood,
    maturity
  };

  refusalLog.push(entry);
  if (refusalLog.length > MAX_LOG_ENTRIES) {
    refusalLog = refusalLog.slice(-MAX_LOG_ENTRIES);
  }

  saveRefusalLog();
}

export function getRefusalLog(): RefusalLogEntry[] {
  return [...refusalLog];
}
