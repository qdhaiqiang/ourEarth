import manifest from '../../content/knowledge.json';

export type KnowledgeStatus = 'ready' | 'planned';
export type KnowledgeKind = 'phenomenon' | 'concept' | 'object' | 'method' | 'question';
export type RelationType = 'part-of' | 'caused-by' | 'affects' | 'prerequisite-of' | 'contrasts-with' | 'used-in';

export interface KnowledgeDomain {
  id: string;
  title: string;
  question: string;
  summary: string;
  accent: string;
}

export interface KnowledgeNode {
  id: string;
  title: string;
  summary: string;
  domainId: string;
  kind: KnowledgeKind;
  status: KnowledgeStatus;
  unitId?: string;
  narrationIds?: string[];
  bodyId?: string;
  sceneId?: string;
  labRoute?: string;
  sourceIds: string[];
  tags: string[];
  aliases: string[];
}

export interface KnowledgeRelation {
  id: string;
  from: string;
  to: string;
  relationType: RelationType;
  statement: string;
  sourceIds: string[];
}

export interface KnowledgeManifest {
  schemaVersion: number;
  updatedAt: string;
  comment: string;
  domains: KnowledgeDomain[];
  knowledge: KnowledgeNode[];
  relations: KnowledgeRelation[];
}

export const KNOWLEDGE_MANIFEST = manifest as KnowledgeManifest;
export const KNOWLEDGE_DOMAINS = KNOWLEDGE_MANIFEST.domains;
export const KNOWLEDGE_NODES = KNOWLEDGE_MANIFEST.knowledge;
export const KNOWLEDGE_RELATIONS = KNOWLEDGE_MANIFEST.relations;
