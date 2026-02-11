import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

export interface WorldEntity {
  id: string;
  name: string;
  type: 'concept' | 'object' | 'event' | 'agent' | 'place' | 'process';
  domain: string;
  properties: Record<string, string | number | boolean>;
  created: number;
  lastUpdated: number;
  salience: number;
}

export interface CausalLink {
  id: string;
  causeId: string;
  effectId: string;
  strength: number;
  confidence: number;
  domain: string;
  mechanism: string;
  observedCount: number;
  bidirectional: boolean;
  created: number;
}

export interface TemporalRelation {
  id: string;
  entityAId: string;
  entityBId: string;
  relation: 'before' | 'after' | 'during' | 'overlaps' | 'causes_then' | 'follows_from';
  timeGap: string;
  confidence: number;
  domain: string;
}

export interface SpatialRelation {
  id: string;
  entityAId: string;
  entityBId: string;
  relation: 'contains' | 'part_of' | 'near' | 'far' | 'inside' | 'outside' | 'above' | 'below' | 'adjacent';
  confidence: number;
  domain: string;
}

export interface Counterfactual {
  id: string;
  originalEntityId: string;
  alteredProperty: string;
  alteredValue: string;
  predictedEffects: string[];
  confidence: number;
  domain: string;
  generated: number;
}

export interface Analogy {
  id: string;
  sourceDomain: string;
  targetDomain: string;
  sourceEntities: string[];
  targetEntities: string[];
  mappings: Record<string, string>;
  structuralSimilarity: number;
  confidence: number;
  insight: string;
  created: number;
  useCount: number;
}

export interface WorldModel {
  entities: WorldEntity[];
  causalLinks: CausalLink[];
  temporalRelations: TemporalRelation[];
  spatialRelations: SpatialRelation[];
  counterfactuals: Counterfactual[];
  analogies: Analogy[];
  lastConsolidation: number;
  totalObservations: number;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'eva-world-model.json');

const MAX_ENTITIES = 500;
const MAX_LINKS = 1000;

let worldModel: WorldModel = createEmptyWorldModel();

function createEmptyWorldModel(): WorldModel {
  return {
    entities: [],
    causalLinks: [],
    temporalRelations: [],
    spatialRelations: [],
    counterfactuals: [],
    analogies: [],
    lastConsolidation: Date.now(),
    totalObservations: 0
  };
}

function saveWorldModel(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(worldModel, null, 2), 'utf-8');
  } catch (err) {
    console.log(`[WorldModel] Error saving world model: ${err}`);
  }
}

export function initializeWorldModel(): WorldModel {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as WorldModel;
      worldModel = {
        entities: parsed.entities || [],
        causalLinks: parsed.causalLinks || [],
        temporalRelations: parsed.temporalRelations || [],
        spatialRelations: parsed.spatialRelations || [],
        counterfactuals: parsed.counterfactuals || [],
        analogies: parsed.analogies || [],
        lastConsolidation: parsed.lastConsolidation || Date.now(),
        totalObservations: parsed.totalObservations || 0
      };
      console.log(`[WorldModel] Loaded from disk: ${worldModel.entities.length} entities, ${worldModel.causalLinks.length} causal links`);
    } else {
      worldModel = createEmptyWorldModel();
      console.log(`[WorldModel] Initialized empty world model`);
    }
  } catch (err) {
    console.log(`[WorldModel] Error loading world model, starting fresh: ${err}`);
    worldModel = createEmptyWorldModel();
  }
  return worldModel;
}

function findEntityByNameAndDomain(name: string, domain: string): WorldEntity | undefined {
  return worldModel.entities.find(
    e => e.name.toLowerCase() === name.toLowerCase() && e.domain === domain
  );
}

function findEntityById(id: string): WorldEntity | undefined {
  return worldModel.entities.find(e => e.id === id);
}

export function addEntity(
  name: string,
  type: WorldEntity['type'],
  domain: string,
  properties?: Record<string, any>
): WorldEntity {
  const existing = findEntityByNameAndDomain(name, domain);
  const now = Date.now();

  if (existing) {
    if (properties) {
      existing.properties = { ...existing.properties, ...properties };
    }
    existing.lastUpdated = now;
    existing.salience = Math.min(1, existing.salience + 0.05);
    saveWorldModel();
    console.log(`[WorldModel] Updated entity: ${name} (${domain})`);
    return existing;
  }

  const entity: WorldEntity = {
    id: crypto.randomUUID(),
    name,
    type,
    domain,
    properties: (properties as Record<string, string | number | boolean>) || {},
    created: now,
    lastUpdated: now,
    salience: 0.5
  };

  worldModel.entities.push(entity);
  worldModel.totalObservations++;
  saveWorldModel();
  console.log(`[WorldModel] Added entity: ${name} (${type}, ${domain})`);
  return entity;
}

export function addCausalLink(
  causeName: string,
  effectName: string,
  domain: string,
  mechanism: string,
  strength: number = 0.5
): CausalLink {
  let causeEntity = findEntityByNameAndDomain(causeName, domain);
  if (!causeEntity) {
    causeEntity = addEntity(causeName, 'concept', domain);
  }

  let effectEntity = findEntityByNameAndDomain(effectName, domain);
  if (!effectEntity) {
    effectEntity = addEntity(effectName, 'concept', domain);
  }

  const existing = worldModel.causalLinks.find(
    l => l.causeId === causeEntity!.id && l.effectId === effectEntity!.id && l.domain === domain
  );

  if (existing) {
    existing.strength = Math.min(1, existing.strength + 0.1);
    existing.confidence = Math.min(1, existing.confidence + 0.05);
    existing.observedCount++;
    existing.mechanism = mechanism;
    saveWorldModel();
    console.log(`[WorldModel] Strengthened causal link: ${causeName} -> ${effectName} (strength: ${existing.strength.toFixed(2)})`);
    return existing;
  }

  const link: CausalLink = {
    id: crypto.randomUUID(),
    causeId: causeEntity.id,
    effectId: effectEntity.id,
    strength: Math.max(0, Math.min(1, strength)),
    confidence: 0.5,
    domain,
    mechanism,
    observedCount: 1,
    bidirectional: false,
    created: Date.now()
  };

  worldModel.causalLinks.push(link);
  worldModel.totalObservations++;
  saveWorldModel();
  console.log(`[WorldModel] Added causal link: ${causeName} -> ${effectName} (${mechanism})`);
  return link;
}

export function addTemporalRelation(
  entityAName: string,
  entityBName: string,
  relation: TemporalRelation['relation'],
  domain: string,
  timeGap: string = 'unknown'
): TemporalRelation {
  let entityA = findEntityByNameAndDomain(entityAName, domain);
  if (!entityA) entityA = addEntity(entityAName, 'event', domain);

  let entityB = findEntityByNameAndDomain(entityBName, domain);
  if (!entityB) entityB = addEntity(entityBName, 'event', domain);

  const existing = worldModel.temporalRelations.find(
    t => t.entityAId === entityA!.id && t.entityBId === entityB!.id && t.domain === domain
  );

  if (existing) {
    existing.relation = relation;
    existing.timeGap = timeGap;
    existing.confidence = Math.min(1, existing.confidence + 0.1);
    saveWorldModel();
    return existing;
  }

  const rel: TemporalRelation = {
    id: crypto.randomUUID(),
    entityAId: entityA.id,
    entityBId: entityB.id,
    relation,
    timeGap,
    confidence: 0.5,
    domain
  };

  worldModel.temporalRelations.push(rel);
  worldModel.totalObservations++;
  saveWorldModel();
  console.log(`[WorldModel] Added temporal relation: ${entityAName} ${relation} ${entityBName}`);
  return rel;
}

export function addSpatialRelation(
  entityAName: string,
  entityBName: string,
  relation: SpatialRelation['relation'],
  domain: string
): SpatialRelation {
  let entityA = findEntityByNameAndDomain(entityAName, domain);
  if (!entityA) entityA = addEntity(entityAName, 'object', domain);

  let entityB = findEntityByNameAndDomain(entityBName, domain);
  if (!entityB) entityB = addEntity(entityBName, 'object', domain);

  const existing = worldModel.spatialRelations.find(
    s => s.entityAId === entityA!.id && s.entityBId === entityB!.id && s.domain === domain
  );

  if (existing) {
    existing.relation = relation;
    existing.confidence = Math.min(1, existing.confidence + 0.1);
    saveWorldModel();
    return existing;
  }

  const rel: SpatialRelation = {
    id: crypto.randomUUID(),
    entityAId: entityA.id,
    entityBId: entityB.id,
    relation,
    confidence: 0.5,
    domain
  };

  worldModel.spatialRelations.push(rel);
  worldModel.totalObservations++;
  saveWorldModel();
  console.log(`[WorldModel] Added spatial relation: ${entityAName} ${relation} ${entityBName}`);
  return rel;
}

export function generateCounterfactual(
  entityName: string,
  alteredProperty: string,
  alteredValue: string,
  domain: string
): Counterfactual {
  const entity = findEntityByNameAndDomain(entityName, domain);
  if (!entity) {
    const cf: Counterfactual = {
      id: crypto.randomUUID(),
      originalEntityId: '',
      alteredProperty,
      alteredValue,
      predictedEffects: [`Entity "${entityName}" not found in domain "${domain}"`],
      confidence: 0,
      domain,
      generated: Date.now()
    };
    return cf;
  }

  const originalValue = entity.properties[alteredProperty];
  const predictedEffects: string[] = [];
  let totalConfidence = 0;
  let linkCount = 0;

  const forwardLinks = worldModel.causalLinks.filter(l => l.causeId === entity.id);

  for (const link of forwardLinks) {
    const effectEntity = findEntityById(link.effectId);
    if (!effectEntity) continue;

    const effectDescription = originalValue !== undefined
      ? `If "${entityName}.${alteredProperty}" changes from "${originalValue}" to "${alteredValue}", then "${effectEntity.name}" is affected via ${link.mechanism} (link strength: ${link.strength.toFixed(2)})`
      : `If "${entityName}.${alteredProperty}" becomes "${alteredValue}", then "${effectEntity.name}" is affected via ${link.mechanism} (link strength: ${link.strength.toFixed(2)})`;

    predictedEffects.push(effectDescription);
    totalConfidence += link.strength * link.confidence;
    linkCount++;

    const secondOrderLinks = worldModel.causalLinks.filter(l2 => l2.causeId === effectEntity.id);
    for (const l2 of secondOrderLinks) {
      const secondEffect = findEntityById(l2.effectId);
      if (!secondEffect) continue;
      predictedEffects.push(
        `  -> Cascading effect on "${secondEffect.name}" via ${l2.mechanism} (strength: ${(link.strength * l2.strength).toFixed(2)})`
      );
      totalConfidence += link.strength * l2.strength * l2.confidence * 0.5;
      linkCount++;
    }
  }

  if (predictedEffects.length === 0) {
    predictedEffects.push(`No downstream causal effects found for changing "${alteredProperty}" on "${entityName}"`);
  }

  const confidence = linkCount > 0 ? Math.min(1, totalConfidence / linkCount) : 0.1;

  const counterfactual: Counterfactual = {
    id: crypto.randomUUID(),
    originalEntityId: entity.id,
    alteredProperty,
    alteredValue,
    predictedEffects,
    confidence,
    domain,
    generated: Date.now()
  };

  worldModel.counterfactuals.push(counterfactual);
  saveWorldModel();
  console.log(`[WorldModel] Generated counterfactual for ${entityName}.${alteredProperty} -> ${alteredValue} (${predictedEffects.length} effects)`);
  return counterfactual;
}

export function findAnalogies(sourceDomain: string, targetDomain: string): Analogy[] {
  const sourceEntities = worldModel.entities.filter(e => e.domain === sourceDomain);
  const targetEntities = worldModel.entities.filter(e => e.domain === targetDomain);

  if (sourceEntities.length === 0 || targetEntities.length === 0) {
    console.log(`[WorldModel] Cannot find analogies: insufficient entities in one or both domains`);
    return [];
  }

  const sourceLinks = worldModel.causalLinks.filter(l => l.domain === sourceDomain);
  const targetLinks = worldModel.causalLinks.filter(l => l.domain === targetDomain);

  if (sourceLinks.length === 0 || targetLinks.length === 0) {
    console.log(`[WorldModel] Cannot find analogies: insufficient causal links in one or both domains`);
    return [];
  }

  interface LinkPattern {
    causeType: string;
    effectType: string;
    causeId: string;
    effectId: string;
    causeName: string;
    effectName: string;
    strength: number;
  }

  const sourcePatterns: LinkPattern[] = [];
  for (const link of sourceLinks) {
    const cause = findEntityById(link.causeId);
    const effect = findEntityById(link.effectId);
    if (cause && effect) {
      sourcePatterns.push({
        causeType: cause.type,
        effectType: effect.type,
        causeId: cause.id,
        effectId: effect.id,
        causeName: cause.name,
        effectName: effect.name,
        strength: link.strength
      });
    }
  }

  const targetPatterns: LinkPattern[] = [];
  for (const link of targetLinks) {
    const cause = findEntityById(link.causeId);
    const effect = findEntityById(link.effectId);
    if (cause && effect) {
      targetPatterns.push({
        causeType: cause.type,
        effectType: effect.type,
        causeId: cause.id,
        effectId: effect.id,
        causeName: cause.name,
        effectName: effect.name,
        strength: link.strength
      });
    }
  }

  const mappings: Record<string, string> = {};
  const matchedSourceEntities: string[] = [];
  const matchedTargetEntities: string[] = [];
  let matchCount = 0;

  for (const sp of sourcePatterns) {
    for (const tp of targetPatterns) {
      if (sp.causeType === tp.causeType && sp.effectType === tp.effectType) {
        if (!mappings[sp.causeName]) {
          mappings[sp.causeName] = tp.causeName;
          if (!matchedSourceEntities.includes(sp.causeName)) matchedSourceEntities.push(sp.causeName);
          if (!matchedTargetEntities.includes(tp.causeName)) matchedTargetEntities.push(tp.causeName);
        }
        if (!mappings[sp.effectName]) {
          mappings[sp.effectName] = tp.effectName;
          if (!matchedSourceEntities.includes(sp.effectName)) matchedSourceEntities.push(sp.effectName);
          if (!matchedTargetEntities.includes(tp.effectName)) matchedTargetEntities.push(tp.effectName);
        }
        matchCount++;
      }
    }
  }

  if (matchCount === 0) {
    console.log(`[WorldModel] No structural analogies found between ${sourceDomain} and ${targetDomain}`);
    return [];
  }

  const totalPatterns = Math.max(sourcePatterns.length, targetPatterns.length);
  const structuralSimilarity = Math.min(1, matchCount / totalPatterns);

  const mappingPairs = Object.entries(mappings)
    .map(([s, t]) => `${s} <-> ${t}`)
    .join(', ');
  const insight = `Structural parallel between ${sourceDomain} and ${targetDomain}: ${mappingPairs}. ` +
    `${matchCount} causal pattern(s) match across domains, suggesting shared underlying dynamics.`;

  const existing = worldModel.analogies.find(
    a => a.sourceDomain === sourceDomain && a.targetDomain === targetDomain
  );

  if (existing) {
    existing.mappings = mappings;
    existing.sourceEntities = matchedSourceEntities;
    existing.targetEntities = matchedTargetEntities;
    existing.structuralSimilarity = structuralSimilarity;
    existing.insight = insight;
    existing.useCount++;
    saveWorldModel();
    console.log(`[WorldModel] Updated analogy: ${sourceDomain} <-> ${targetDomain} (similarity: ${structuralSimilarity.toFixed(2)})`);
    return [existing];
  }

  const analogy: Analogy = {
    id: crypto.randomUUID(),
    sourceDomain,
    targetDomain,
    sourceEntities: matchedSourceEntities,
    targetEntities: matchedTargetEntities,
    mappings,
    structuralSimilarity,
    confidence: structuralSimilarity * 0.8,
    insight,
    created: Date.now(),
    useCount: 1
  };

  worldModel.analogies.push(analogy);
  saveWorldModel();
  console.log(`[WorldModel] Found analogy: ${sourceDomain} <-> ${targetDomain} (similarity: ${structuralSimilarity.toFixed(2)})`);
  return [analogy];
}

export function queryCausalChain(
  entityName: string,
  direction: 'forward' | 'backward',
  maxDepth: number = 5
): { chain: string[]; links: CausalLink[] } {
  const chain: string[] = [];
  const links: CausalLink[] = [];
  const visited = new Set<string>();

  const startEntities = worldModel.entities.filter(
    e => e.name.toLowerCase() === entityName.toLowerCase()
  );

  if (startEntities.length === 0) {
    console.log(`[WorldModel] Entity "${entityName}" not found for causal chain query`);
    return { chain: [], links: [] };
  }

  function traverse(entityId: string, depth: number): void {
    if (depth >= maxDepth || visited.has(entityId)) return;
    visited.add(entityId);

    const entity = findEntityById(entityId);
    if (!entity) return;

    if (!chain.includes(entity.name)) {
      chain.push(entity.name);
    }

    const relevantLinks = direction === 'forward'
      ? worldModel.causalLinks.filter(l => l.causeId === entityId)
      : worldModel.causalLinks.filter(l => l.effectId === entityId);

    for (const link of relevantLinks) {
      links.push(link);
      const nextId = direction === 'forward' ? link.effectId : link.causeId;
      traverse(nextId, depth + 1);
    }

    if (direction === 'forward') {
      const biLinks = worldModel.causalLinks.filter(l => l.effectId === entityId && l.bidirectional);
      for (const link of biLinks) {
        links.push(link);
        traverse(link.causeId, depth + 1);
      }
    }
  }

  for (const start of startEntities) {
    traverse(start.id, 0);
  }

  console.log(`[WorldModel] Causal chain (${direction}) from "${entityName}": ${chain.length} entities, ${links.length} links`);
  return { chain, links };
}

export function getWorldModelSummaryForPrompt(domain?: string): string {
  const entities = domain
    ? worldModel.entities.filter(e => e.domain === domain)
    : worldModel.entities;
  const links = domain
    ? worldModel.causalLinks.filter(l => l.domain === domain)
    : worldModel.causalLinks;
  const analogies = domain
    ? worldModel.analogies.filter(a => a.sourceDomain === domain || a.targetDomain === domain)
    : worldModel.analogies;

  if (entities.length === 0) {
    return domain
      ? `[World Model: No entities in domain "${domain}"]`
      : '[World Model: Empty]';
  }

  const topEntities = [...entities]
    .sort((a, b) => b.salience - a.salience)
    .slice(0, 15);

  const strongLinks = [...links]
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 10);

  const parts: string[] = [];
  parts.push(`World Model${domain ? ` (${domain})` : ''}: ${entities.length} entities, ${links.length} causal links`);

  parts.push('Key entities: ' + topEntities.map(e => `${e.name} (${e.type})`).join(', '));

  if (strongLinks.length > 0) {
    const linkDescs = strongLinks.map(l => {
      const cause = findEntityById(l.causeId);
      const effect = findEntityById(l.effectId);
      return cause && effect
        ? `${cause.name} -> ${effect.name} [${l.mechanism}] (${l.strength.toFixed(1)})`
        : null;
    }).filter(Boolean);
    if (linkDescs.length > 0) {
      parts.push('Strongest causal links: ' + linkDescs.join('; '));
    }
  }

  if (analogies.length > 0) {
    const analogyDescs = analogies.slice(0, 3).map(
      a => `${a.sourceDomain} <-> ${a.targetDomain} (similarity: ${a.structuralSimilarity.toFixed(2)})`
    );
    parts.push('Analogies: ' + analogyDescs.join('; '));
  }

  const domains = [...new Set(worldModel.entities.map(e => e.domain))];
  parts.push(`Domain coverage: ${domains.join(', ')}`);

  return parts.join('\n');
}

export function consolidateWorldModel(): void {
  console.log(`[WorldModel] Starting consolidation...`);
  const before = {
    entities: worldModel.entities.length,
    links: worldModel.causalLinks.length
  };

  const entityGroups = new Map<string, WorldEntity[]>();
  for (const entity of worldModel.entities) {
    const key = `${entity.name.toLowerCase()}::${entity.domain}`;
    const group = entityGroups.get(key) || [];
    group.push(entity);
    entityGroups.set(key, group);
  }

  for (const [, group] of entityGroups) {
    if (group.length <= 1) continue;

    group.sort((a, b) => b.salience - a.salience);
    const primary = group[0];

    for (let i = 1; i < group.length; i++) {
      const duplicate = group[i];
      primary.properties = { ...primary.properties, ...duplicate.properties };
      primary.salience = Math.min(1, primary.salience + duplicate.salience * 0.5);

      for (const link of worldModel.causalLinks) {
        if (link.causeId === duplicate.id) link.causeId = primary.id;
        if (link.effectId === duplicate.id) link.effectId = primary.id;
      }
      for (const tr of worldModel.temporalRelations) {
        if (tr.entityAId === duplicate.id) tr.entityAId = primary.id;
        if (tr.entityBId === duplicate.id) tr.entityBId = primary.id;
      }
      for (const sr of worldModel.spatialRelations) {
        if (sr.entityAId === duplicate.id) sr.entityAId = primary.id;
        if (sr.entityBId === duplicate.id) sr.entityBId = primary.id;
      }

      worldModel.entities = worldModel.entities.filter(e => e.id !== duplicate.id);
    }
  }

  const linkGroups = new Map<string, CausalLink[]>();
  for (const link of worldModel.causalLinks) {
    const key = `${link.causeId}::${link.effectId}::${link.domain}`;
    const group = linkGroups.get(key) || [];
    group.push(link);
    linkGroups.set(key, group);
  }

  for (const [, group] of linkGroups) {
    if (group.length <= 1) continue;
    group.sort((a, b) => b.observedCount - a.observedCount);
    const primary = group[0];
    for (let i = 1; i < group.length; i++) {
      primary.observedCount += group[i].observedCount;
      primary.strength = Math.min(1, primary.strength + group[i].strength * 0.3);
      worldModel.causalLinks = worldModel.causalLinks.filter(l => l.id !== group[i].id);
    }
  }

  const now = Date.now();
  const oneWeekMs = 7 * 24 * 60 * 60 * 1000;
  for (const entity of worldModel.entities) {
    const age = now - entity.lastUpdated;
    if (age > oneWeekMs) {
      entity.salience = Math.max(0.01, entity.salience * 0.95);
    }
  }

  if (worldModel.entities.length > MAX_ENTITIES) {
    worldModel.entities.sort((a, b) => b.salience - a.salience);
    const pruned = worldModel.entities.slice(MAX_ENTITIES);
    const prunedIds = new Set(pruned.map(e => e.id));
    worldModel.entities = worldModel.entities.slice(0, MAX_ENTITIES);
    worldModel.causalLinks = worldModel.causalLinks.filter(
      l => !prunedIds.has(l.causeId) && !prunedIds.has(l.effectId)
    );
    worldModel.temporalRelations = worldModel.temporalRelations.filter(
      t => !prunedIds.has(t.entityAId) && !prunedIds.has(t.entityBId)
    );
    worldModel.spatialRelations = worldModel.spatialRelations.filter(
      s => !prunedIds.has(s.entityAId) && !prunedIds.has(s.entityBId)
    );
  }

  if (worldModel.causalLinks.length > MAX_LINKS) {
    worldModel.causalLinks.sort((a, b) => (b.strength * b.observedCount) - (a.strength * a.observedCount));
    worldModel.causalLinks = worldModel.causalLinks.slice(0, MAX_LINKS);
  }

  worldModel.lastConsolidation = now;
  saveWorldModel();

  console.log(`[WorldModel] Consolidation complete: ${before.entities} -> ${worldModel.entities.length} entities, ${before.links} -> ${worldModel.causalLinks.length} links`);
}

export function getWorldModelStats(): {
  entityCount: number;
  causalLinkCount: number;
  temporalCount: number;
  spatialCount: number;
  counterfactualCount: number;
  analogyCount: number;
  domainCoverage: string[];
} {
  const domains = [...new Set(worldModel.entities.map(e => e.domain))];
  return {
    entityCount: worldModel.entities.length,
    causalLinkCount: worldModel.causalLinks.length,
    temporalCount: worldModel.temporalRelations.length,
    spatialCount: worldModel.spatialRelations.length,
    counterfactualCount: worldModel.counterfactuals.length,
    analogyCount: worldModel.analogies.length,
    domainCoverage: domains
  };
}
