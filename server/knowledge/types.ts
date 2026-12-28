export type KnowledgeStatus = 'brouillon' | 'en_attente' | 'valide' | 'archive';

/** Normalized canonical lifecycle required for publication & indexing control */
export type PublicationLifecycleStatus =
  | 'draft'
  | 'pending'
  | 'under_review'
  | 'approved'
  | 'published'
  | 'rejected'
  | 'archived';

export type IndexingStatus = 'indexed' | 'not_indexed' | 'error';

export type KnowledgeType =
  | 'concept'
  | 'formule'
  | 'methode'
  | 'reglementation'
  | 'cas_pratique';

export type CoverageStatus = 'complete' | 'partial' | 'absent' | 'out_of_domain' | 'ambiguous';

export type QuestionCategory = 'in_domain' | 'out_of_domain' | 'ambiguous';

export type SearchMode = 'hybrid_lexical_graph' | 'hybrid_vector_lexical';

export interface SubdomainNode {
  id: string;
  domainId: string;
  name: string;
  description: string;
  order: number;
}

export interface DomainChapterNode {
  id: string;
  domainId: string;
  name: string;
  order: number;
}

export interface DomainNode {
  id: string;
  code: string;
  name: string;
  description: string;
  order: number;
  active?: boolean;
  subdomains: SubdomainNode[];
  chapters?: DomainChapterNode[];
}

export interface KnowledgeFormula {
  label: string;
  latex: string;
  notes?: string;
}

export interface KnowledgeVariable {
  symbol: string;
  meaning: string;
  unit?: string;
}

export interface KnowledgeExample {
  title: string;
  scenario: string;
  solution: string;
}

export interface KnowledgeExercise {
  id: string;
  statement: string;
  solution: string;
}

export interface KnowledgeSource {
  id: string;
  title: string;
  reference: string;
  kind: 'manuel' | 'cours' | 'reglementation' | 'note_pedagogique' | 'test_fictif';
  url?: string;
}

/**
 * Core knowledge record designed to map cleanly to Cloudflare D1 rows
 * and future R2 document attachments + Vectorize embeddings.
 */
export interface KnowledgeItem {
  id: string;
  code: string;
  type: KnowledgeType;
  title: string;
  domainId: string;
  subdomainId: string;
  chapter: string;
  definition: string;
  detailedExplanation: string;
  formulas: KnowledgeFormula[];
  variables: KnowledgeVariable[];
  practicalExamples: KnowledgeExample[];
  applications: string[];
  exercises: KnowledgeExercise[];
  corrections: string[];
  sources: KnowledgeSource[];
  author: string;
  createdAt: string;
  updatedAt: string;
  status: KnowledgeStatus;
  version: number;
  /** Lexical retrieval enrichment for future semantic transition */
  synonyms: string[];
  technicalTerms: string[];
  /** Explicit graph links to related knowledge IDs */
  relatedKnowledgeIds: string[];
  /** Optional boundaries indicating known gaps for partial coverage detection */
  missingCoverageTopics?: string[];
  /** Optional R2 object keys for attached course documents (future step) */
  documentKeysR2?: string[];
  /** Optional flag strictly distinguishing fictive test data from real courses */
  isTestData: boolean;
  /** Canonical lifecycle status: only 'published' is accessible to the chat */
  lifecycleStatus?: PublicationLifecycleStatus;
  /** Traceability metadata for mandatory Source : mod/[name]/[DD-MM-YYYY] attribution */
  authorId?: string;
  moderatorId?: string;
  moderatorName?: string;
  validatedAt?: string;
  publishedAt?: string;
  /** Optional extended fields from Teacher Portal */
  importance?: string;
  advantages?: string[];
  disadvantages?: string[];
  /** Optional document learning provenance for Step 4 */
  sourceDocumentId?: string;
  sourceDocumentName?: string;
  sourcePage?: string;
  /** Real search index synchronization state */
  indexingStatus?: IndexingStatus;
  indexedAt?: string;
  indexingError?: string;
}

export interface KnowledgeCitation {
  id: string;
  code: string;
  title: string;
  domainId: string;
  domainName: string;
  subdomainName: string;
  chapter: string;
  sourceReference: string;
  sourceTitle: string;
  version: number;
  status: KnowledgeStatus;
  lifecycleStatus?: PublicationLifecycleStatus;
  isTestData: boolean;
  relevanceScore: number;
  matchedReasons: string[];
  author?: string;
  moderatorId?: string;
  moderatorName?: string;
  publishedAt?: string;
  /** Optional original document provenance when extracted via Step 4 */
  sourceDocumentId?: string;
  sourceDocumentName?: string;
  sourcePage?: string;
  /** Preformatted exact source line when valid publication metadata exists */
  sourceAttribution?: string;
}

export interface KnowledgeSearchMatch {
  item: KnowledgeItem;
  score: number;
  lexicalScore: number;
  synonymScore: number;
  phraseScore: number;
  vectorScore: number;
  relationExpanded: boolean;
  matchedTerms: string[];
  matchedReasons: string[];
}

export interface KnowledgeSearchResult {
  query: string;
  questionCategory: QuestionCategory;
  detectedDomainId: string | null;
  detectedDomainName: string | null;
  isOutOfDomain: boolean;
  isAmbiguous: boolean;
  coverage: CoverageStatus;
  searchMode: SearchMode;
  matches: KnowledgeSearchMatch[];
  citations: KnowledgeCitation[];
  missingAspects: string[];
  clarificationMessage?: string;
}

export interface KnowledgeRepository {
  readonly backendName: string;
  readonly isCloudflareConnected: boolean;
  listDomains(): Promise<DomainNode[]>;
  listItems(options?: {
    domainId?: string;
    subdomainId?: string;
    statuses?: KnowledgeStatus[];
  }): Promise<KnowledgeItem[]>;
  getItemById(id: string): Promise<KnowledgeItem | null>;
  countByStatus(): Promise<Record<KnowledgeStatus, number>>;
}

export interface DocumentStorageAdapter {
  readonly backendName: string;
  readonly isConnected: boolean;
  getDocumentUrl(objectKey: string): Promise<string | null>;
}

export interface VectorSearchHit {
  id: string;
  score: number;
}

export interface VectorIndexAdapter {
  readonly backendName: string;
  readonly isConnected: boolean;
  query(vector: number[], topK: number): Promise<VectorSearchHit[]>;
  upsert(entries: Array<{ id: string; values: number[]; metadata?: Record<string, string> }>): Promise<void>;
}

export interface KnowledgeSystemStatus {
  storageBackend: string;
  vectorBackend: string;
  documentBackend: string;
  cloudflareConnected: boolean;
  searchMode: SearchMode;
  countsByStatus: Record<KnowledgeStatus, number>;
  testDataCount: number;
  domainsCount: number;
  subdomainsCount: number;
  notice: string;
}
