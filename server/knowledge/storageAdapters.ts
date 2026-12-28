import { INITIAL_DOMAINS } from './domains.ts';
import { FICTIVE_TEST_KNOWLEDGE } from './testDataset.ts';
import { teacherStore } from '../teacher/store.ts';
import type {
  DocumentStorageAdapter,
  DomainNode,
  KnowledgeItem,
  KnowledgeRepository,
  KnowledgeStatus,
  VectorIndexAdapter,
  VectorSearchHit,
} from './types.ts';

/**
 * Provisional in-memory repository used for local development and validation testing.
 * Implements KnowledgeRepository so a Cloudflare D1 adapter can replace it directly later.
 */
export class InMemoryKnowledgeRepository implements KnowledgeRepository {
  readonly backendName = 'in-memory-provisional';
  readonly isCloudflareConnected = false;

  private readonly domains: DomainNode[];
  private readonly items: KnowledgeItem[];

  constructor(
    domains: DomainNode[] = INITIAL_DOMAINS,
    items: KnowledgeItem[] = FICTIVE_TEST_KNOWLEDGE,
  ) {
    this.domains = domains;
    this.items = items;
  }

  async listDomains(): Promise<DomainNode[]> {
    return this.domains;
  }

  async listItems(options?: {
    domainId?: string;
    subdomainId?: string;
    statuses?: KnowledgeStatus[];
  }): Promise<KnowledgeItem[]> {
    const allowedStatuses = options?.statuses ? new Set(options.statuses) : null;
    return this.items.filter((item) => {
      if (options?.domainId && item.domainId !== options.domainId) return false;
      if (options?.subdomainId && item.subdomainId !== options.subdomainId) return false;
      if (allowedStatuses && !allowedStatuses.has(item.status)) return false;
      return true;
    });
  }

  async getItemById(id: string): Promise<KnowledgeItem | null> {
    return this.items.find((item) => item.id === id || item.code === id) ?? null;
  }

  async countByStatus(): Promise<Record<KnowledgeStatus, number>> {
    const counts: Record<KnowledgeStatus, number> = {
      brouillon: 0,
      en_attente: 0,
      valide: 0,
      archive: 0,
    };
    for (const item of this.items) {
      counts[item.status] += 1;
    }
    return counts;
  }
}

/**
 * Placeholder adapter representing future Cloudflare R2 storage for PDFs/course files.
 * Honestly reports that R2 is not yet connected.
 */
export class UnconnectedR2DocumentStorage implements DocumentStorageAdapter {
  readonly backendName = 'cloudflare-r2-not-connected';
  readonly isConnected = false;

  async getDocumentUrl(_objectKey: string): Promise<string | null> {
    return null;
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Provisional vector index abstraction mirroring Cloudflare Vectorize query/upsert contracts.
 * Swap this class for a Cloudflare Vectorize binding once deployed on Workers.
 */
export class InMemoryVectorIndexAdapter implements VectorIndexAdapter {
  readonly backendName = 'in-memory-vector-placeholder';
  readonly isConnected = false;

  private readonly vectors = new Map<string, number[]>();

  async upsert(
    entries: Array<{ id: string; values: number[]; metadata?: Record<string, string> }>,
  ): Promise<void> {
    for (const entry of entries) {
      this.vectors.set(entry.id, entry.values);
    }
  }

  async query(vector: number[], topK: number): Promise<VectorSearchHit[]> {
    if (this.vectors.size === 0) return [];
    const hits: VectorSearchHit[] = [];
    for (const [id, values] of this.vectors.entries()) {
      const score = cosineSimilarity(vector, values);
      hits.push({ id, score });
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, topK);
  }
}

/**
 * Singleton data access layer.
 * `knowledgeRepository` points directly to the persistent Step 3 teacher store
 * so newly validated teacher contributions immediately feed search, library, and chat.
 * In Cloudflare Workers migration, replace only these three instantiations.
 */
export const knowledgeRepository: KnowledgeRepository = teacherStore;
export const documentStorageAdapter: DocumentStorageAdapter = new UnconnectedR2DocumentStorage();
export const vectorIndexAdapter: VectorIndexAdapter = new InMemoryVectorIndexAdapter();
