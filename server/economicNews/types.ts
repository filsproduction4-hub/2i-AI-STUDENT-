/**
 * Core domain types for 2i Economic News (strictly isolated from the pedagogical engine).
 * Free of Node.js built-ins so it compiles identically on Node.js (Express) and Cloudflare Workers (Edge).
 */

export type EconomicNewsCountryId =
  | 'congo_brazzaville'
  | 'cameroun'
  | 'gabon'
  | 'tchad'
  | 'rca'
  | 'guinee_equatoriale'
  | 'rdc'
  | 'regional_cemac';

export type EconomicNewsCategoryId =
  | 'banque'
  | 'finance'
  | 'assurance'
  | 'economie_nationale'
  | 'politique_monetaire'
  | 'bourse'
  | 'entrepreneuriat'
  | 'energie_ressources'
  | 'fiscalite_administration';

export type EconomicNewsVerificationStatus = 'verified' | 'partial' | 'unverified';

export type EconomicNewsPublicationStatus =
  | 'draft'
  | 'pending_review'
  | 'published'
  | 'rejected'
  | 'archived';

export type EconomicNewsSourceMethod = 'rss' | 'api' | 'html_public';

export type EconomicNewsSourceHealth = 'unknown' | 'ok' | 'degraded' | 'unavailable';

export interface EconomicNewsCountryDef {
  id: EconomicNewsCountryId;
  code: string;
  name: string;
  shortName: string;
  priority: number; // 1 = Congo-Brazzaville (highest priority)
  isCemac: boolean;
  cities: string[];
  keywords: string[];
}

export interface EconomicNewsCategoryDef {
  id: EconomicNewsCategoryId;
  letter: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I';
  name: string;
  description: string;
  keywords: string[];
}

export interface EconomicNewsSource {
  id: string;
  name: string;
  baseUrl: string;
  feedUrl?: string;
  method: EconomicNewsSourceMethod;
  countryFocus: EconomicNewsCountryId[];
  defaultCategories: EconomicNewsCategoryId[];
  officialInstitution: boolean;
  enabled: boolean;
  requiresLiveVerification: boolean;
  usageNotes: string;
  healthStatus: EconomicNewsSourceHealth;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EconomicNewsArticle {
  id: string;
  originalTitle: string;
  simplifiedTitle: string;
  countryId: EconomicNewsCountryId;
  cityOrRegion: string | null;
  categoryId: EconomicNewsCategoryId;
  originalPublishedAt: string;
  originalTimezone: string | null;
  collectedAt: string;
  sourceId: string;
  sourceName: string;
  originalUrl: string;
  quickSummary: string;
  detailedSummary: string;
  economicImpactAnalysis: string;
  imageUrl: string | null;
  imageAuthorized: boolean;
  verificationStatus: EconomicNewsVerificationStatus;
  verificationNotes: string | null;
  publicationStatus: EconomicNewsPublicationStatus;
  isImportant: boolean;
  fingerprint: string;
  viewCount: number;
  createdAt: string;
  updatedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
}

export interface EconomicNewsArticleIndexItem {
  id: string;
  simplifiedTitle: string;
  originalTitle: string;
  countryId: EconomicNewsCountryId;
  cityOrRegion: string | null;
  categoryId: EconomicNewsCategoryId;
  originalPublishedAt: string;
  collectedAt: string;
  sourceId: string;
  sourceName: string;
  originalUrl: string;
  quickSummary: string;
  verificationStatus: EconomicNewsVerificationStatus;
  publicationStatus: EconomicNewsPublicationStatus;
  isImportant: boolean;
  fingerprint: string;
}

export interface EconomicNewsDailyEdition {
  id: string; // YYYY-MM-DD in Africa/Brazzaville
  date: string;
  timezone: 'Africa/Brazzaville';
  title: string;
  articleIds: string[];
  congoArticleIds: string[];
  regionalArticleIds: string[];
  publishedAt: string | null;
  status: 'draft' | 'published';
  verifiedCount: number;
}

export interface EconomicNewsCollectionLog {
  id: string;
  startedAt: string;
  finishedAt: string;
  trigger: 'scheduled' | 'manual_admin';
  status: 'ok' | 'partial' | 'error';
  sourcesChecked: number;
  sourcesSucceeded: number;
  sourcesFailed: number;
  itemsFetched: number;
  duplicatesSkipped: number;
  articlesCreated: number;
  pendingReviewCreated: number;
  errors: Array<{
    sourceId: string;
    sourceName: string;
    message: string;
    httpStatus?: number;
  }>;
}

export interface EconomicNewsSettings {
  displayTimezone: 'Africa/Brazzaville';
  prioritizeCongoBrazzaville: boolean;
  requireManualValidationBeforePublish: boolean;
  dailyScheduleCron: string;
  maxArticlesPerRun: number;
  maxFetchBytesPerSource: number;
  fetchTimeoutMs: number;
  summarizationEnabled: boolean;
  dailyNotificationsEnabled: boolean;
  updatedAt: string;
}

export interface EconomicNewsStats {
  totalViews: number;
  viewsByArticleId: Record<string, number>;
  viewsByCountryId: Partial<Record<EconomicNewsCountryId, number>>;
  viewsByCategoryId: Partial<Record<EconomicNewsCategoryId, number>>;
  updatedAt: string;
}

/**
 * Minimal Cloudflare KV interface so this module has zero hard dependency on
 * @cloudflare/workers-types and stays compatible with both Node tests and Workers runtime.
 */
export interface EconomicNewsKvNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete?(key: string): Promise<void>;
}

/**
 * Official KV key registry for 2i Economic News.
 * Strictly isolated from QUOTA_KV and DB_2I_KNOWLEDGE.
 */
export const ECONOMIC_NEWS_KV_KEYS = {
  articlesIndex: 'ECONOMIC_NEWS_ARTICLES',
  articlePrefix: 'ECONOMIC_NEWS_ARTICLE:',
  sources: 'ECONOMIC_NEWS_SOURCES',
  dailyEditions: 'ECONOMIC_NEWS_DAILY_EDITIONS',
  collectionLogs: 'ECONOMIC_NEWS_COLLECTION_LOGS',
  settings: 'ECONOMIC_NEWS_SETTINGS',
  stats: 'ECONOMIC_NEWS_STATS',
} as const;

export function buildArticleKvKey(articleId: string): string {
  return `${ECONOMIC_NEWS_KV_KEYS.articlePrefix}${articleId}`;
}

export interface EconomicNewsStorageAdapter {
  readonly backendName: 'cloudflare-kv' | 'local-json-dev';
  readonly isPersistentCloudStorage: boolean;
  listArticleIndex(): Promise<EconomicNewsArticleIndexItem[]>;
  getArticleById(id: string): Promise<EconomicNewsArticle | null>;
  saveArticle(article: EconomicNewsArticle): Promise<void>;
  deleteArticle(id: string): Promise<void>;
  listSources(): Promise<EconomicNewsSource[]>;
  saveSources(sources: EconomicNewsSource[]): Promise<void>;
  listDailyEditions(): Promise<EconomicNewsDailyEdition[]>;
  saveDailyEdition(edition: EconomicNewsDailyEdition): Promise<void>;
  listCollectionLogs(limit?: number): Promise<EconomicNewsCollectionLog[]>;
  appendCollectionLog(log: EconomicNewsCollectionLog): Promise<void>;
  getSettings(): Promise<EconomicNewsSettings>;
  saveSettings(settings: EconomicNewsSettings): Promise<void>;
  getStats(): Promise<EconomicNewsStats>;
  incrementArticleView(
    articleId: string,
    countryId: EconomicNewsCountryId,
    categoryId: EconomicNewsCategoryId,
  ): Promise<void>;
}
