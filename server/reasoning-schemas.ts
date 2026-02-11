import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

export interface ReasoningSchema {
  id: string;
  name: string;
  description: string;
  abstractPattern: string;
  applicabilityCues: string[];
  domainOrigin: string;
  domainsApplied: Record<string, { attempts: number; successes: number; avgQuality: number }>;
  promptSnippet: string;
  structureHint: string;
  created: number;
  lastUsed: number;
  totalUses: number;
  successRate: number;
  confidence: number;
}

export interface SchemaMatch {
  schema: ReasoningSchema;
  relevance: number;
  reason: string;
}

export interface SchemaLibrary {
  schemas: ReasoningSchema[];
  totalApplications: number;
  successfulTransfers: number;
  lastUpdated: number;
}

const DATA_PATH = path.join(process.cwd(), 'data', 'eva-reasoning-schemas.json');

let library: SchemaLibrary = {
  schemas: [],
  totalApplications: 0,
  successfulTransfers: 0,
  lastUpdated: Date.now(),
};

function saveLibrary(): void {
  try {
    const dir = path.dirname(DATA_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DATA_PATH, JSON.stringify(library, null, 2), 'utf-8');
    console.log('[ReasoningSchemas] Library saved to disk');
  } catch (err) {
    console.log('[ReasoningSchemas] Failed to save library:', err);
  }
}

function loadLibrary(): SchemaLibrary | null {
  try {
    if (fs.existsSync(DATA_PATH)) {
      const raw = fs.readFileSync(DATA_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as SchemaLibrary;
      console.log(`[ReasoningSchemas] Loaded ${parsed.schemas.length} schemas from disk`);
      return parsed;
    }
  } catch (err) {
    console.log('[ReasoningSchemas] Failed to load library:', err);
  }
  return null;
}

function makeSeedSchema(
  name: string,
  description: string,
  abstractPattern: string,
  applicabilityCues: string[],
  promptSnippet: string,
  structureHint: string
): ReasoningSchema {
  return {
    id: crypto.randomUUID(),
    name,
    description,
    abstractPattern,
    applicabilityCues,
    domainOrigin: 'built-in',
    domainsApplied: {},
    promptSnippet,
    structureHint,
    created: Date.now(),
    lastUsed: Date.now(),
    totalUses: 0,
    successRate: 0.5,
    confidence: 0.5,
  };
}

function buildSeedSchemas(): ReasoningSchema[] {
  return [
    makeSeedSchema(
      'decomposition',
      'Break complex problems into sub-components.',
      'Identify components → analyze each → synthesize.',
      ['complex', 'multiple parts', 'how to', 'step by step'],
      'Break this problem into smaller sub-components. Address each part individually, then combine your findings into a coherent whole.',
      'Use numbered steps or clear sections for each component. Conclude with a synthesis paragraph.'
    ),
    makeSeedSchema(
      'analogy_transfer',
      'Find parallels in familiar domains.',
      'Map structure from known domain → identify correspondences → transfer insights.',
      ['like', 'similar to', 'reminds me', 'compare'],
      'Find a parallel in a well-understood domain. Map the structural similarities, then transfer the insights back to the current problem.',
      'Start with the analogy, then map correspondences explicitly, then derive conclusions.'
    ),
    makeSeedSchema(
      'first_principles',
      'Reason from fundamental truths.',
      'Identify axioms → derive consequences → build up from foundations.',
      ['why', 'fundamental', 'basic', 'underlying'],
      'Strip away assumptions. Identify the most basic truths that are undeniable, then reason upward from those foundations.',
      'Begin with axioms or base truths. Build each conclusion on the previous one. Keep the logical chain visible.'
    ),
    makeSeedSchema(
      'dialectical',
      'Consider opposing viewpoints.',
      'Thesis → antithesis → synthesis.',
      ['debate', 'argue', 'contrast', 'on the other hand'],
      'Present the strongest version of one position, then the strongest opposing position, then find what survives the collision.',
      'Three-part structure: thesis, antithesis, synthesis. Give each position genuine weight.'
    ),
    makeSeedSchema(
      'recursive_refinement',
      'Iteratively improve an answer.',
      'Initial attempt → critique → refine → repeat.',
      ['better', 'improve', 'refine', 'deeper'],
      'Start with a rough answer. Critique it honestly. Refine based on the critique. Repeat until the answer is sharp.',
      'Show the refinement process. Each iteration should visibly improve on the last.'
    ),
    makeSeedSchema(
      'causal_chain',
      'Trace cause and effect.',
      'Identify cause → trace effects → map chain.',
      ['because', 'caused by', 'leads to', 'consequence'],
      'Identify the root cause, then trace each effect forward through the chain. Map the full causal pathway.',
      'Linear chain structure. Each step should clearly cause the next. Highlight key branching points.'
    ),
    makeSeedSchema(
      'constraint_satisfaction',
      'Work within given bounds.',
      'List constraints → generate candidates → filter by constraints.',
      ['must', 'cannot', 'limited', 'within'],
      'First enumerate all constraints explicitly. Then generate candidate solutions. Filter candidates against each constraint systematically.',
      'Start with constraint list. Then candidates. Then systematic filtering. End with surviving solutions.'
    ),
    makeSeedSchema(
      'pattern_recognition',
      'Find recurring structures.',
      'Gather examples → abstract common structure → predict.',
      ['pattern', 'recurring', 'trend', 'repeated'],
      'Collect concrete examples first. Look for the common structure underlying them. Use that structure to predict or explain.',
      'Examples first, then abstraction, then prediction. Make the pattern explicit before applying it.'
    ),
  ];
}

export function initializeReasoningSchemas(): void {
  const loaded = loadLibrary();
  if (loaded) {
    library = loaded;
  } else {
    library = {
      schemas: buildSeedSchemas(),
      totalApplications: 0,
      successfulTransfers: 0,
      lastUpdated: Date.now(),
    };
    saveLibrary();
    console.log('[ReasoningSchemas] Initialized with seed schemas');
  }
}

export function selectSchemas(context: string, domain?: string, limit: number = 3): SchemaMatch[] {
  const contextLower = context.toLowerCase();
  const matches: SchemaMatch[] = [];

  for (const schema of library.schemas) {
    let relevance = 0;
    const reasons: string[] = [];

    let cueHits = 0;
    const matchedCues: string[] = [];
    for (const cue of schema.applicabilityCues) {
      if (contextLower.includes(cue.toLowerCase())) {
        cueHits++;
        matchedCues.push(cue);
      }
    }
    if (schema.applicabilityCues.length > 0) {
      relevance = cueHits / schema.applicabilityCues.length;
    }
    if (matchedCues.length > 0) {
      reasons.push(`Matched cues: ${matchedCues.join(', ')}`);
    }

    if (domain && schema.domainsApplied[domain]) {
      const domainStats = schema.domainsApplied[domain];
      if (domainStats.attempts > 0) {
        const domainSuccessRate = domainStats.successes / domainStats.attempts;
        if (domainSuccessRate > 0.5) {
          relevance += 0.2 * domainSuccessRate;
          reasons.push(`Previously successful in domain "${domain}" (${(domainSuccessRate * 100).toFixed(0)}%)`);
        } else if (domainSuccessRate < 0.3) {
          relevance -= 0.15;
          reasons.push(`Low success in domain "${domain}" (${(domainSuccessRate * 100).toFixed(0)}%)`);
        }
      }
    }

    relevance += schema.confidence * 0.15;
    if (schema.confidence > 0.7) {
      reasons.push(`High confidence schema (${(schema.confidence * 100).toFixed(0)}%)`);
    }

    relevance = Math.max(0, Math.min(1, relevance));

    if (relevance > 0 || reasons.length > 0) {
      matches.push({
        schema,
        relevance,
        reason: reasons.length > 0 ? reasons.join('; ') : 'General applicability',
      });
    }
  }

  matches.sort((a, b) => b.relevance - a.relevance);
  return matches.slice(0, limit);
}

export function recordSchemaOutcome(schemaId: string, domain: string, success: boolean, quality: number): void {
  const schema = library.schemas.find(s => s.id === schemaId);
  if (!schema) {
    console.log(`[ReasoningSchemas] Schema not found: ${schemaId}`);
    return;
  }

  if (!schema.domainsApplied[domain]) {
    schema.domainsApplied[domain] = { attempts: 0, successes: 0, avgQuality: 0 };
  }

  const domainStats = schema.domainsApplied[domain];
  domainStats.attempts++;
  if (success) {
    domainStats.successes++;
  }
  domainStats.avgQuality = (domainStats.avgQuality * (domainStats.attempts - 1) + quality) / domainStats.attempts;

  schema.totalUses++;
  schema.lastUsed = Date.now();

  let totalSuccesses = 0;
  let totalAttempts = 0;
  for (const d of Object.values(schema.domainsApplied)) {
    totalSuccesses += d.successes;
    totalAttempts += d.attempts;
  }
  schema.successRate = totalAttempts > 0 ? totalSuccesses / totalAttempts : 0.5;

  library.totalApplications++;
  if (success && domain !== schema.domainOrigin) {
    library.successfulTransfers++;
  }
  library.lastUpdated = Date.now();

  saveLibrary();
  console.log(`[ReasoningSchemas] Recorded outcome for "${schema.name}" in domain "${domain}": success=${success}, quality=${quality.toFixed(2)}`);
}

export function createSchema(
  name: string,
  description: string,
  abstractPattern: string,
  applicabilityCues: string[],
  domainOrigin: string,
  promptSnippet: string,
  structureHint: string
): ReasoningSchema {
  const schema: ReasoningSchema = {
    id: crypto.randomUUID(),
    name,
    description,
    abstractPattern,
    applicabilityCues,
    domainOrigin,
    domainsApplied: {},
    promptSnippet,
    structureHint,
    created: Date.now(),
    lastUsed: Date.now(),
    totalUses: 0,
    successRate: 0.5,
    confidence: 0.3,
  };

  library.schemas.push(schema);
  library.lastUpdated = Date.now();
  saveLibrary();

  console.log(`[ReasoningSchemas] Created new schema: "${name}" from domain "${domainOrigin}"`);
  return schema;
}

export function getSchemaDirectiveForPrompt(context: string, domain?: string): string {
  const matches = selectSchemas(context, domain, 2);
  if (matches.length === 0) {
    return '';
  }

  const parts: string[] = ['[Reasoning Strategy]'];

  for (const match of matches) {
    const s = match.schema;
    parts.push(`Schema: ${s.name} (relevance: ${(match.relevance * 100).toFixed(0)}%)`);
    parts.push(`Pattern: ${s.abstractPattern}`);
    parts.push(`Approach: ${s.promptSnippet}`);
    parts.push(`Structure: ${s.structureHint}`);
    if (match.reason) {
      parts.push(`Why: ${match.reason}`);
    }
    parts.push('');
  }

  return parts.join('\n');
}

export function getTransferStats(): {
  totalSchemas: number;
  totalTransfers: number;
  successRate: number;
  topSchemas: { name: string; successRate: number; domainsCount: number }[];
} {
  const topSchemas = library.schemas
    .map(s => ({
      name: s.name,
      successRate: s.successRate,
      domainsCount: Object.keys(s.domainsApplied).length,
    }))
    .sort((a, b) => b.successRate - a.successRate)
    .slice(0, 10);

  return {
    totalSchemas: library.schemas.length,
    totalTransfers: library.successfulTransfers,
    successRate: library.totalApplications > 0
      ? library.successfulTransfers / library.totalApplications
      : 0,
    topSchemas,
  };
}

export function evolveSchemas(): void {
  const now = Date.now();
  const oneWeek = 7 * 24 * 60 * 60 * 1000;
  const oneMonth = 30 * 24 * 60 * 60 * 1000;

  for (const schema of library.schemas) {
    if (schema.successRate > 0.7 && schema.totalUses >= 5) {
      schema.confidence = Math.min(1, schema.confidence + 0.05);
    }

    if (now - schema.lastUsed > oneMonth && schema.totalUses < 3) {
      schema.confidence = Math.max(0.1, schema.confidence - 0.1);
    } else if (now - schema.lastUsed > oneWeek && schema.totalUses < 2) {
      schema.confidence = Math.max(0.1, schema.confidence - 0.05);
    }

    if (schema.successRate < 0.2 && schema.totalUses >= 5) {
      schema.confidence = Math.max(0.1, schema.confidence - 0.1);
    }
  }

  const schemasByPattern = new Map<string, ReasoningSchema[]>();
  for (const schema of library.schemas) {
    const key = schema.abstractPattern.toLowerCase().trim();
    if (!schemasByPattern.has(key)) {
      schemasByPattern.set(key, []);
    }
    schemasByPattern.get(key)!.push(schema);
  }

  const patternKeys = Array.from(schemasByPattern.keys());
  for (const patternKey of patternKeys) {
    const group = schemasByPattern.get(patternKey)!;
    if (group.length > 1) {
      group.sort((a, b) => b.totalUses - a.totalUses || b.confidence - a.confidence);
      const primary = group[0];

      for (let i = 1; i < group.length; i++) {
        const duplicate = group[i];
        for (const cue of duplicate.applicabilityCues) {
          if (!primary.applicabilityCues.includes(cue)) {
            primary.applicabilityCues.push(cue);
          }
        }
        const domainEntries = Object.entries(duplicate.domainsApplied) as Array<[string, { attempts: number; successes: number; avgQuality: number }]>;
        for (const [domain, stats] of domainEntries) {
          if (!primary.domainsApplied[domain]) {
            primary.domainsApplied[domain] = { attempts: stats.attempts, successes: stats.successes, avgQuality: stats.avgQuality };
          } else {
            primary.domainsApplied[domain].attempts += stats.attempts;
            primary.domainsApplied[domain].successes += stats.successes;
            const totalAttempts = primary.domainsApplied[domain].attempts;
            primary.domainsApplied[domain].avgQuality =
              (primary.domainsApplied[domain].avgQuality * (totalAttempts - stats.attempts) + stats.avgQuality * stats.attempts) / totalAttempts;
          }
        }
        primary.totalUses += duplicate.totalUses;

        library.schemas = library.schemas.filter(s => s.id !== duplicate.id);
        console.log(`[ReasoningSchemas] Merged duplicate schema "${duplicate.name}" into "${primary.name}"`);
      }
    }
  }

  library.lastUpdated = now;
  saveLibrary();
  console.log(`[ReasoningSchemas] Evolution complete. ${library.schemas.length} schemas in library.`);
}
