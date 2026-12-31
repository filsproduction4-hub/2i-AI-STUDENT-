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

export interface EconomicNewsCountrySummary {
  id: EconomicNewsCountryId;
  code: string;
  name: string;
  shortName: string;
  priority: number;
  isCemac: boolean;
  publishedCount?: number;
}

export interface EconomicNewsCategorySummary {
  id: EconomicNewsCategoryId;
  letter: string;
  name: string;
  description: string;
  publishedCount?: number;
}

export interface EconomicNewsArticleSummary {
  id: string;
  originalTitle: string;
  simplifiedTitle: string;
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
}

export interface EconomicNewsArticleDetail extends EconomicNewsArticleSummary {
  originalTimezone: string | null;
  detailedSummary: string;
  economicImpactAnalysis: string;
  imageUrl: string | null;
  imageAuthorized: boolean;
  verificationNotes: string | null;
  viewCount: number;
}

export interface EconomicNewsDailyEdition {
  id: string;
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

export interface EconomicNewsNotificationPref {
  enabled: boolean;
  lastNotifiedEditionId: string | null;
}

export interface EconomicNewsFilterParams {
  country?: EconomicNewsCountryId;
  category?: EconomicNewsCategoryId;
  date?: string;
  sourceId?: string;
  q?: string;
}
