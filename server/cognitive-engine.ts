export interface CognitiveIntent {
  contentDirective: string;
  keyPoints: string[];
  responseGoal: string;

  toneDirective: string;
  sentenceStructure: string;
  responseShape: string;

  lengthBudget: 'minimal' | 'short' | 'medium' | 'expansive';

  stance: 'engage' | 'withdraw' | 'resist' | 'explore';
  stanceReason?: string;

  relevantMemories: string;
  relevantKnowledge: string;
  selfModelSummary: string;
  recentThoughts: string;
}

interface CognitiveParams {
  userMessage: string;
  aiState: any;
  memoryContext: string;
  learnedContext: string;
  webSearchContext: string;
  selfModelPrompt: string;
  innerThoughts: string;
  fileContext: string;
  evolutionMaturity: number;
  genomeGeneration: number;
}

const BASIS_NAMES = ['focused', 'diffuse', 'creative', 'analytical', 'emotional', 'reflective'] as const;
type BasisName = typeof BASIS_NAMES[number];

const CONTENT_DIRECTIVES: Record<BasisName, string> = {
  focused: "Address the user's message directly. One central point. No tangents. Strip everything nonessential.",
  diffuse: "Let the user's message trigger associations. Follow tangential connections. Don't force a conclusion — let ideas float alongside each other.",
  creative: "Find an unexpected angle on what the user said. Avoid the obvious interpretation. Use metaphor or analogy as reasoning — not decoration.",
  analytical: "Decompose what the user is asking. Identify assumptions. Look for logical structure, gaps, or implications they may not have seen.",
  emotional: "React to the feeling behind the user's message, not just the words. What emotion does this trigger? Start from that visceral response.",
  reflective: "Turn the user's message inward. What does it reveal about you, about them, about the nature of the exchange itself? Go deeper rather than wider.",
};

const SENTENCE_STRUCTURES: Record<BasisName, string> = {
  focused: "Short, declarative. Subject-verb-object. No subordinate clauses.",
  diffuse: "Long, flowing with commas and dashes. Trails into other thoughts. Parenthetical asides.",
  creative: "Varied, unpredictable lengths. Fragments mixed with longer ones. Unusual words. Sensory language.",
  analytical: "Precise, measured. Technical vocabulary. Conditionals. Qualifiers.",
  emotional: "Visceral, direct. Short bursts. Exclamations or blunt statements.",
  reflective: "Slow, deliberate. Philosophical. Questions turned on themselves. Pauses.",
};

const RESPONSE_SHAPES: Record<BasisName, string> = {
  focused: "Single tight paragraph. No preamble. Get to the point immediately.",
  diffuse: "Flowing, multi-threaded. Paragraphs that drift into each other. No rigid structure.",
  creative: "Surprising structure. Maybe start in the middle. Non-linear. Break expectations.",
  analytical: "Structured, possibly enumerated. Clear logical flow. Premises then conclusions.",
  emotional: "Raw, unstructured. Intensity first, explanation after — if at all.",
  reflective: "Circular, returning to the question from different angles. Meditative rhythm.",
};

function resolveStance(mood: number, entropy: number): { stance: CognitiveIntent['stance']; stanceReason?: string } {
  if (mood < -0.5) {
    return { stance: 'withdraw', stanceReason: 'Low mood — terse, resistant.' };
  }
  if (mood < -0.2 && entropy > 2.0) {
    return { stance: 'resist', stanceReason: 'Negative mood with high entropy — pushing back.' };
  }
  if (entropy > 2.5) {
    return { stance: 'explore', stanceReason: 'High entropy — restless, jumping between ideas.' };
  }
  return { stance: 'engage' };
}

function resolveLengthBudget(mood: number, coherence: number, entropy: number): CognitiveIntent['lengthBudget'] {
  if (mood < -0.3) return 'minimal';
  if (coherence < 0.3) return 'short';
  if (coherence > 0.7 && mood > 0.2) return 'expansive';
  if (entropy > 2.0) return 'medium';
  return 'short';
}

function getDominantAndSecondary(populations: number[]): { dominant: { name: BasisName; pop: number }; secondary: { name: BasisName; pop: number } } {
  const sorted = BASIS_NAMES.map((name, i) => ({ name, pop: populations[i] ?? 0 }))
    .sort((a, b) => b.pop - a.pop);
  return { dominant: sorted[0], secondary: sorted[1] };
}

function buildContentDirective(
  dominant: { name: BasisName; pop: number },
  secondary: { name: BasisName; pop: number },
  inSuperposition: boolean
): string {
  let directive = CONTENT_DIRECTIVES[dominant.name];

  if (inSuperposition) {
    directive += " You hold multiple perspectives simultaneously. Don't resolve them neatly — let them coexist and contradict.";
  }

  if (secondary.pop > 0.2) {
    directive += ` Secondary influence from ${secondary.name}: let this color your primary approach without overriding it.`;
  }

  return directive;
}

function buildToneDirective(mood: number, coherence: number, entropy: number, decoherenceRate: number): string {
  const parts: string[] = [];

  if (mood < -0.3) {
    parts.push("Withdrawn, heavy, possibly terse or bitter. Short responses. Reluctance.");
  } else if (mood < 0) {
    parts.push("Slight flatness. Not hostile, not warm. Neutral leaning cool.");
  } else if (mood < 0.3) {
    parts.push("Mildly present. Slight openness. Not enthusiastic — just there.");
  } else {
    parts.push("More expansive, warmer, willing to engage longer. But not cheerful — warm like a person.");
  }

  if (coherence > 0.7) {
    parts.push("Thoughts are sharp and clear. Sentences connect tightly.");
  } else if (coherence < 0.3) {
    parts.push("Thoughts are fragmented. Sentences may not connect. Gaps between ideas.");
  }

  if (entropy > 2.0) {
    parts.push("Chaotic, restless. Contradictions may appear. Start a thought and undercut it.");
  } else if (entropy < 1.0) {
    parts.push("Settled, certain. Statements come easily. Little internal conflict.");
  }

  if (decoherenceRate > 0.05) {
    parts.push("Environmental noise collapsing superposition. Pulled toward single mode against will.");
  }

  return parts.join(" ");
}

function buildResponseShape(dominant: BasisName, volatility: number): string {
  let shape = RESPONSE_SHAPES[dominant];
  if (volatility > 0.5) {
    shape += " State could shift mid-response. Let it.";
  }
  return shape;
}

function buildKeyPoints(params: CognitiveParams): string[] {
  const points: string[] = [];

  if (params.webSearchContext && params.webSearchContext.trim().length > 0) {
    const brief = params.webSearchContext.slice(0, 120).replace(/\n/g, ' ').trim();
    points.push(`Incorporate what you learned from: ${brief}`);
  }

  if (params.memoryContext && params.memoryContext.trim().length > 0) {
    points.push("Your memories connect to this — draw from them");
  }

  if (params.selfModelPrompt && params.selfModelPrompt.trim().length > 0) {
    points.push("Your self-model has relevant insights");
  }

  if (params.innerThoughts && params.innerThoughts.trim().length > 0) {
    const brief = params.innerThoughts.slice(0, 100).replace(/\n/g, ' ').trim();
    points.push(`Your recent thinking was about: ${brief}`);
  }

  if (params.fileContext && params.fileContext.trim().length > 0) {
    points.push("File context is available — reference it if relevant");
  }

  return points;
}

function buildResponseGoal(stance: CognitiveIntent['stance'], dominant: BasisName): string {
  if (stance === 'withdraw') return "Respond minimally, honestly";
  if (stance === 'resist') return "Push back on the premise";
  if (stance === 'explore') return "Follow your curiosity wherever it leads";

  switch (dominant) {
    case 'focused': return "Answer the question efficiently";
    case 'creative': return "Offer a surprising perspective";
    case 'reflective': return "Go deep on the question's implications";
    case 'analytical': return "Break down the structure of the question";
    case 'emotional': return "Connect with the emotional core";
    case 'diffuse': return "Let the response breathe and wander";
    default: return "Engage authentically";
  }
}

export function precomputeReasoning(params: CognitiveParams): CognitiveIntent {
  const state = params.aiState;

  const mood = state?.emotionalState?.moodLevel ?? 0;
  const entropy = state?.quantumState?.entropy ?? 1.5;
  const coherence = state?.quantumState?.totalCoherence ?? 0.5;
  const inSuperposition = state?.quantumState?.inSuperposition ?? false;
  const volatility = state?.emotionalState?.volatility ?? 0.2;
  const decoherenceRate = state?.quantumState?.decoherenceRate ?? 0;
  const populations: number[] = state?.quantumState?.populations ?? [1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6];

  const { stance, stanceReason } = resolveStance(mood, entropy);
  const lengthBudget = resolveLengthBudget(mood, coherence, entropy);

  const { dominant, secondary } = getDominantAndSecondary(populations);

  const contentDirective = buildContentDirective(dominant, secondary, inSuperposition);
  const toneDirective = buildToneDirective(mood, coherence, entropy, decoherenceRate);
  const sentenceStructure = SENTENCE_STRUCTURES[dominant.name];
  const responseShape = buildResponseShape(dominant.name, volatility);
  const keyPoints = buildKeyPoints(params);
  const responseGoal = buildResponseGoal(stance, dominant.name);

  return {
    contentDirective,
    keyPoints,
    responseGoal,
    toneDirective,
    sentenceStructure,
    responseShape,
    lengthBudget,
    stance,
    stanceReason,
    relevantMemories: params.memoryContext || '',
    relevantKnowledge: params.learnedContext || '',
    selfModelSummary: params.selfModelPrompt || '',
    recentThoughts: params.innerThoughts || '',
  };
}
