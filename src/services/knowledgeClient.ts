import type {
  CoverageStatus,
  KnowledgeCitation,
  KnowledgeDomainSummary,
  KnowledgeItemDetail,
  KnowledgeItemSummary,
  KnowledgeSystemStatus,
} from '../types';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export interface KnowledgeSearchResponse {
  query: string;
  detectedDomainId: string | null;
  detectedDomainName: string | null;
  isOutOfDomain: boolean;
  coverage: CoverageStatus;
  searchMode: 'hybrid_lexical_graph' | 'hybrid_vector_lexical';
  citations: KnowledgeCitation[];
  missingAspects: string[];
}

export const knowledgeClient = {
  async fetchStatus(): Promise<KnowledgeSystemStatus> {
    const res = await fetch(`${API_BASE_URL}/api/knowledge/status`, { cache: 'no-store' });
    if (!res.ok) throw new Error('Impossible de lire le statut de la bibliothèque.');
    return (await res.json()) as KnowledgeSystemStatus;
  },

  async fetchDomains(): Promise<KnowledgeDomainSummary[]> {
    const res = await fetch(`${API_BASE_URL}/api/knowledge/domains`, { cache: 'no-store' });
    if (!res.ok) throw new Error('Impossible de charger les domaines.');
    const data = (await res.json()) as { domains: KnowledgeDomainSummary[] };
    return data.domains;
  },

  async fetchItems(filters?: {
    domainId?: string;
    subdomainId?: string;
  }): Promise<KnowledgeItemSummary[]> {
    const params = new URLSearchParams();
    if (filters?.domainId) params.set('domainId', filters.domainId);
    if (filters?.subdomainId) params.set('subdomainId', filters.subdomainId);
    const qs = params.toString();
    const res = await fetch(`${API_BASE_URL}/api/knowledge/items${qs ? `?${qs}` : ''}`, {
      cache: 'no-store',
    });
    if (!res.ok) throw new Error('Impossible de charger les connaissances.');
    const data = (await res.json()) as { items: KnowledgeItemSummary[] };
    return data.items;
  },

  async fetchItemDetail(id: string): Promise<KnowledgeItemDetail> {
    const res = await fetch(`${API_BASE_URL}/api/knowledge/items/${encodeURIComponent(id)}`, {
      cache: 'no-store',
    });
    if (!res.ok) throw new Error('Fiche introuvable ou non validée.');
    const data = (await res.json()) as { item: KnowledgeItemDetail };
    return data.item;
  },

  async search(query: string): Promise<KnowledgeSearchResponse> {
    const res = await fetch(`${API_BASE_URL}/api/knowledge/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    if (!res.ok) throw new Error('Erreur lors de la recherche.');
    return (await res.json()) as KnowledgeSearchResponse;
  },
};
