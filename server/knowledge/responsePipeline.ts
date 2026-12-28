import {
  documentStorageAdapter,
  knowledgeRepository,
  vectorIndexAdapter,
} from './storageAdapters.ts';
import { centralSearchIndex } from './searchIndex.ts';
import { searchValidatedKnowledge } from './searchEngine.ts';
import type { KnowledgeSearchResult, KnowledgeSystemStatus } from './types.ts';

export {
  AMBIGUOUS_QUESTION_MESSAGE,
  buildGroundedReferenceBlock,
  buildGroundedSystemPrompt,
  buildMandatorySourceFooter,
  EXACT_ABSENT_KNOWLEDGE_MESSAGE,
  getAmbiguousQuestionMessage,
  getGreetingMessage,
  getOutOfDomainMessage,
  GREETING_MESSAGE,
  isPureGreeting,
  OUT_OF_DOMAIN_MESSAGE,
} from './grounding.ts';

export async function runKnowledgeRetrieval(query: string): Promise<KnowledgeSearchResult> {
  const allDomains = await knowledgeRepository.listDomains();
  const activeDomains = allDomains.filter((d) => d.active !== false);
  const activeDomainIds = new Set(activeDomains.map((d) => d.id));
  // Query the live synchronized CentralSearchIndex (single source of truth, published items in active domains ONLY)
  const indexedEntries = centralSearchIndex
    .getAllPublishedEntries()
    .filter((entry) => activeDomainIds.has(entry.item.domainId));

  return searchValidatedKnowledge(query, {
    domains: activeDomains,
    indexedEntries,
    vectorIndex: vectorIndexAdapter,
  });
}

export async function getKnowledgeSystemStatus(): Promise<KnowledgeSystemStatus> {
  const [allDomains, allItems, countsByStatus] = await Promise.all([
    knowledgeRepository.listDomains(),
    knowledgeRepository.listItems(),
    knowledgeRepository.countByStatus(),
  ]);

  const activeDomains = allDomains.filter((d) => d.active !== false);
  const subdomainsCount = activeDomains.reduce((acc, d) => acc + d.subdomains.length, 0);
  const testDataCount = allItems.filter((item) => item.isTestData).length;

  return {
    storageBackend: knowledgeRepository.backendName,
    vectorBackend: vectorIndexAdapter.backendName,
    documentBackend: documentStorageAdapter.backendName,
    cloudflareConnected: knowledgeRepository.isCloudflareConnected,
    searchMode: vectorIndexAdapter.isConnected ? 'hybrid_vector_lexical' : 'hybrid_lexical_graph',
    countsByStatus,
    testDataCount,
    domainsCount: activeDomains.length,
    subdomainsCount,
    notice:
      'Source unique de vérité serveur (server/data/2i-store.json) synchronisée avec l’index central en direct. Cloudflare D1, R2 et Vectorize ne sont pas encore connectés.',
  };
}
