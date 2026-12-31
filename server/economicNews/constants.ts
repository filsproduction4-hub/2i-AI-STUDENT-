import type {
  EconomicNewsArticle,
  EconomicNewsArticleIndexItem,
  EconomicNewsCategoryDef,
  EconomicNewsCountryDef,
  EconomicNewsPublicationStatus,
  EconomicNewsSettings,
  EconomicNewsSource,
  EconomicNewsStats,
  EconomicNewsVerificationStatus,
} from './types';

export const ECONOMIC_NEWS_TIMEZONE = 'Africa/Brazzaville' as const;

export const ECONOMIC_NEWS_COUNTRIES: readonly EconomicNewsCountryDef[] = [
  {
    id: 'congo_brazzaville',
    code: 'CG',
    name: 'Congo-Brazzaville',
    shortName: 'Congo',
    priority: 1,
    isCemac: true,
    cities: [
      'Brazzaville',
      'Pointe-Noire',
      'Dolisie',
      'Oyo',
      'Ouesso',
      'Nkayi',
      'Owando',
      'Impfondo',
      'Kinkala',
      'Madingou',
      'Djambala',
      'Ewo',
      'Sibiti',
    ],
    keywords: [
      'congo-brazzaville',
      'république du congo',
      'congo brazzaville',
      'brazzaville',
      'pointe-noire',
      'dolisie',
      'oyo',
      'ouesso',
      'congolaise',
      'congolais',
      'niari',
      'kouilou',
      'cuvette',
      'sangha',
      'likouala',
      'bouenza',
      'pool',
      'plateaux',
      'lékoumou',
    ],
  },
  {
    id: 'cameroun',
    code: 'CM',
    name: 'Cameroun',
    shortName: 'Cameroun',
    priority: 2,
    isCemac: true,
    cities: ['Yaoundé', 'Douala', 'Bafoussam', 'Garoua', 'Kribi', 'Limbé'],
    keywords: ['cameroun', 'yaoundé', 'yaounde', 'douala', 'camerounais', 'kribi'],
  },
  {
    id: 'gabon',
    code: 'GA',
    name: 'Gabon',
    shortName: 'Gabon',
    priority: 3,
    isCemac: true,
    cities: ['Libreville', 'Port-Gentil', 'Franceville', 'Oyem'],
    keywords: ['gabon', 'libreville', 'port-gentil', 'gabonais'],
  },
  {
    id: 'tchad',
    code: 'TD',
    name: 'Tchad',
    shortName: 'Tchad',
    priority: 4,
    isCemac: true,
    cities: ["N'Djamena", 'Moundou', 'Sarh', 'Abéché'],
    keywords: ['tchad', "n'djamena", 'ndjamena', 'tchadien'],
  },
  {
    id: 'rca',
    code: 'CF',
    name: 'République centrafricaine',
    shortName: 'Centrafrique',
    priority: 5,
    isCemac: true,
    cities: ['Bangui', 'Bimbo', 'Berbérati'],
    keywords: ['centrafrique', 'république centrafricaine', 'bangui', 'centrafricain'],
  },
  {
    id: 'guinee_equatoriale',
    code: 'GQ',
    name: 'Guinée équatoriale',
    shortName: 'Guinée éq.',
    priority: 6,
    isCemac: true,
    cities: ['Malabo', 'Bata', 'Oyala'],
    keywords: ['guinée équatoriale', 'guinee equatoriale', 'malabo', 'bata', 'équato-guinéen'],
  },
  {
    id: 'rdc',
    code: 'CD',
    name: 'République démocratique du Congo',
    shortName: 'RDC',
    priority: 7,
    isCemac: false,
    cities: ['Kinshasa', 'Lubumbashi', 'Goma', 'Matadi', 'Mbuji-Mayi', 'Kisangani'],
    keywords: ['rdc', 'république démocratique du congo', 'kinshasa', 'lubumbashi', 'congo-kinshasa'],
  },
  {
    id: 'regional_cemac',
    code: 'CEMAC',
    name: 'Afrique centrale / CEMAC',
    shortName: 'CEMAC',
    priority: 8,
    isCemac: true,
    cities: [],
    keywords: ['cemac', 'beac', 'cobac', 'bvmac', 'afrique centrale', 'franc cfa', 'xaf', 'ceeac'],
  },
] as const;

export const ECONOMIC_NEWS_CATEGORIES: readonly EconomicNewsCategoryDef[] = [
  {
    id: 'banque',
    letter: 'A',
    name: 'Banque',
    description: 'Banques commerciales, produits bancaires, crédits, inclusion financière et réglementation.',
    keywords: ['banque', 'bancaire', 'crédit', 'dépôt', 'inclusion financière', 'prêt', 'taux débiteur', 'microfinance'],
  },
  {
    id: 'finance',
    letter: 'B',
    name: 'Finance',
    description: 'Investissements, financement des entreprises, finances publiques et dette publique.',
    keywords: ['finance', 'investissement', 'dette publique', 'eurobond', 'emprunt', 'financement', 'trésor public'],
  },
  {
    id: 'assurance',
    letter: 'C',
    name: 'Assurance',
    description: 'Compagnies d’assurance, nouveaux produits, auto, vie, santé et réglementation CIMA.',
    keywords: ['assurance', 'assureur', 'cima', 'prime', 'sinistre', 'prévoyance', 'mutuelle', 'réassurance'],
  },
  {
    id: 'economie_nationale',
    letter: 'D',
    name: 'Économie nationale',
    description: 'Croissance économique, inflation, PIB, pouvoir d’achat, emploi et commerce.',
    keywords: ['croissance', 'inflation', 'pib', 'pouvoir d’achat', 'emploi', 'chômage', 'commerce', 'macroéconomie'],
  },
  {
    id: 'politique_monetaire',
    letter: 'E',
    name: 'Politique monétaire',
    description: 'Activités de la BEAC, taux directeurs, franc CFA et réserves de change.',
    keywords: ['beac', 'taux directeur', 'politique monétaire', 'franc cfa', 'xaf', 'réserves de change', 'tiao', 'cobac'],
  },
  {
    id: 'bourse',
    letter: 'F',
    name: 'Bourse',
    description: 'BVMAC, entreprises cotées, obligations, actions et marchés financiers régionaux.',
    keywords: ['bvmac', 'bourse', 'obligation', 'action', 'cotation', 'marché financier', 'appel public à l’épargne'],
  },
  {
    id: 'entrepreneuriat',
    letter: 'G',
    name: 'Entrepreneuriat et entreprises',
    description: 'Création d’entreprises, investissements privés, PME, start-up et grands projets.',
    keywords: ['pme', 'start-up', 'startup', 'entrepreneur', 'entreprise privée', 'industrie', 'projet économique'],
  },
  {
    id: 'energie_ressources',
    letter: 'H',
    name: 'Énergie et ressources naturelles',
    description: 'Pétrole, gaz, mines, électricité, agriculture et infrastructures.',
    keywords: ['pétrole', 'gaz', 'mines', 'électricité', 'énergie', 'agriculture', 'barrage', 'port', 'infrastructure'],
  },
  {
    id: 'fiscalite_administration',
    letter: 'I',
    name: 'Fiscalité et administration',
    description: 'Impôts, douanes, budget de l’État, réglementations et réformes économiques.',
    keywords: ['impôt', 'fiscalité', 'douane', 'budget', 'loi de finances', 'réforme', 'tva', 'trésor'],
  },
] as const;

export const PUBLICATION_STATUS_LABELS: Record<EconomicNewsPublicationStatus, string> = {
  draft: 'Brouillon',
  pending_review: 'En attente de vérification',
  published: 'Publiée',
  rejected: 'Rejetée',
  archived: 'Archivée',
};

export const VERIFICATION_STATUS_LABELS: Record<EconomicNewsVerificationStatus, string> = {
  verified: 'Vérifiée',
  partial: 'Vérification partielle',
  unverified: 'Non vérifiée',
};

const SEED_TS = '2026-12-31T00:00:00.000Z';

/**
 * Initial institutional and economic media sources.
 * Sources lacking a verified RSS/API feed remain disabled until live HTTP verification succeeds
 * (no technical bypass, no assumed API).
 */
export const INITIAL_ECONOMIC_NEWS_SOURCES: readonly EconomicNewsSource[] = [
  {
    id: 'src-financial-afrik',
    name: 'Financial Afrik',
    baseUrl: 'https://www.financialafrik.com/',
    feedUrl: 'https://www.financialafrik.com/feed/',
    method: 'rss',
    countryFocus: ['congo_brazzaville', 'cameroun', 'gabon', 'tchad', 'rca', 'guinee_equatoriale', 'rdc', 'regional_cemac'],
    defaultCategories: ['banque', 'finance', 'bourse', 'assurance'],
    officialInstitution: false,
    enabled: true,
    requiresLiveVerification: true,
    usageNotes: 'Flux RSS 2.0 vérifié (HTTP 200, XML valide, 15 articles récents). API WordPress JSON également exposée (/wp-json/wp/v2/posts). Vérifier les droits de citation d’extrait avant publication.',
    healthStatus: 'ok',
    lastCheckedAt: SEED_TS,
    lastSuccessAt: SEED_TS,
    lastError: null,
    createdAt: SEED_TS,
    updatedAt: SEED_TS,
  },
  {
    id: 'src-aci',
    name: 'Agence congolaise d’information (ACI)',
    baseUrl: 'https://www.aci.cg/',
    feedUrl: 'https://www.aci.cg/feed/',
    method: 'rss',
    countryFocus: ['congo_brazzaville'],
    defaultCategories: ['economie_nationale', 'entrepreneuriat', 'energie_ressources', 'fiscalite_administration'],
    officialInstitution: true,
    enabled: true,
    requiresLiveVerification: true,
    usageNotes: 'Source prioritaire Congo-Brazzaville. Flux RSS 2.0 vérifié (HTTP 200, XML valide, 10 articles récents). La page d’accueil peut être lente (> 8 s) ; privilégier /feed/.',
    healthStatus: 'ok',
    lastCheckedAt: SEED_TS,
    lastSuccessAt: SEED_TS,
    lastError: null,
    createdAt: SEED_TS,
    updatedAt: SEED_TS,
  },
  {
    id: 'src-cemac',
    name: 'CEMAC',
    baseUrl: 'https://cemac.int/',
    feedUrl: 'https://cemac.int/feed/',
    method: 'rss',
    countryFocus: ['regional_cemac', 'congo_brazzaville', 'cameroun', 'gabon', 'tchad', 'rca', 'guinee_equatoriale'],
    defaultCategories: ['economie_nationale', 'fiscalite_administration'],
    officialInstitution: true,
    enabled: true,
    requiresLiveVerification: true,
    usageNotes: 'Flux RSS 2.0 officiel vérifié (HTTP 200, XML valide, 10 articles récents). API WordPress JSON également exposée (/wp-json/wp/v2/posts).',
    healthStatus: 'ok',
    lastCheckedAt: SEED_TS,
    lastSuccessAt: SEED_TS,
    lastError: null,
    createdAt: SEED_TS,
    updatedAt: SEED_TS,
  },
  {
    id: 'src-bvmac',
    name: 'BVMAC (Bourse des Valeurs Mobilières de l’Afrique Centrale)',
    baseUrl: 'https://www.bvm-ac.org/',
    feedUrl: 'https://www.bvm-ac.org/feed/',
    method: 'rss',
    countryFocus: ['regional_cemac', 'congo_brazzaville', 'cameroun', 'gabon', 'tchad', 'rca', 'guinee_equatoriale'],
    defaultCategories: ['bourse', 'finance'],
    officialInstitution: true,
    enabled: true,
    requiresLiveVerification: true,
    usageNotes: 'Domaine officiel corrigé (.com inexistant → www.bvm-ac.org). Flux RSS 2.0 vérifié (HTTP 200, XML valide, 10 articles récents). API WordPress JSON également exposée (/wp-json/wp/v2/posts).',
    healthStatus: 'ok',
    lastCheckedAt: SEED_TS,
    lastSuccessAt: SEED_TS,
    lastError: null,
    createdAt: SEED_TS,
    updatedAt: SEED_TS,
  },
  {
    id: 'src-worldbank',
    name: 'Banque mondiale',
    baseUrl: 'https://www.worldbank.org/',
    feedUrl: 'https://search.worldbank.org/api/v3/wds?format=json&rows=20&fl=docdt,display_title,url,abstracts&qterm=Congo',
    method: 'api',
    countryFocus: ['congo_brazzaville', 'cameroun', 'gabon', 'tchad', 'rca', 'guinee_equatoriale', 'rdc', 'regional_cemac'],
    defaultCategories: ['economie_nationale', 'finance', 'fiscalite_administration'],
    officialInstitution: true,
    enabled: true,
    requiresLiveVerification: true,
    usageNotes: 'L’ancienne URL RSS /en/news/feed retourne HTTP 404. Utiliser l’API officielle publique JSON WDS v3 (HTTP 200 en GET) et api.worldbank.org/v2/ pour les indicateurs macroéconomiques.',
    healthStatus: 'ok',
    lastCheckedAt: SEED_TS,
    lastSuccessAt: SEED_TS,
    lastError: null,
    createdAt: SEED_TS,
    updatedAt: SEED_TS,
  },
  {
    id: 'src-afdb',
    name: 'Banque africaine de développement (BAD)',
    baseUrl: 'https://www.afdb.org/',
    feedUrl: 'https://www.afdb.org/en/news-and-events/rss',
    method: 'rss',
    countryFocus: ['congo_brazzaville', 'cameroun', 'gabon', 'tchad', 'rca', 'guinee_equatoriale', 'rdc', 'regional_cemac'],
    defaultCategories: ['finance', 'economie_nationale', 'energie_ressources'],
    officialInstitution: true,
    enabled: false,
    requiresLiveVerification: true,
    usageNotes: 'Désactivée (aucun contournement) : HTTP 403 avec challenge Cloudflare (cf-mitigated: challenge) sur /en/rss-feeds, /en/news-and-events/rss et /fr/actualites-et-evenements/rss. Envisager une autre méthode officielle (alertes/flux autorisé) ou ajout manuel admin.',
    healthStatus: 'unavailable',
    lastCheckedAt: SEED_TS,
    lastSuccessAt: null,
    lastError: 'HTTP 403 — Challenge Cloudflare (cf-mitigated: challenge)',
    createdAt: SEED_TS,
    updatedAt: SEED_TS,
  },
  {
    id: 'src-imf',
    name: 'Fonds monétaire international (FMI)',
    baseUrl: 'https://www.imf.org/',
    feedUrl: 'https://www.imf.org/en/News/RSS',
    method: 'rss',
    countryFocus: ['congo_brazzaville', 'cameroun', 'gabon', 'tchad', 'rca', 'guinee_equatoriale', 'rdc', 'regional_cemac'],
    defaultCategories: ['economie_nationale', 'politique_monetaire', 'fiscalite_administration'],
    officialInstitution: true,
    enabled: false,
    requiresLiveVerification: true,
    usageNotes: 'Désactivée (aucun contournement) : HTTP 403 WAF Akamai (AkamaiGHost) sur /en/News/RSS, /en/publications/rss et /en/Blogs/rss. Envisager une méthode officielle autorisée ou ajout manuel admin.',
    healthStatus: 'unavailable',
    lastCheckedAt: SEED_TS,
    lastSuccessAt: null,
    lastError: 'HTTP 403 — Protection WAF Akamai (AkamaiGHost)',
    createdAt: SEED_TS,
    updatedAt: SEED_TS,
  },
  {
    id: 'src-beac',
    name: 'BEAC (Banque des États de l’Afrique Centrale)',
    baseUrl: 'https://www.beac.int/',
    method: 'html_public',
    countryFocus: ['regional_cemac', 'congo_brazzaville', 'cameroun', 'gabon', 'tchad', 'rca', 'guinee_equatoriale'],
    defaultCategories: ['politique_monetaire', 'banque'],
    officialInstitution: true,
    enabled: false,
    requiresLiveVerification: true,
    usageNotes: 'À vérifier hors sandbox : erreur DNS locale sur www.beac.int (HTTP 502 proxy : no such host) alors que beac.int sans www retourne nginx 404. Aucun flux RSS public confirmé à ce stade.',
    healthStatus: 'unknown',
    lastCheckedAt: SEED_TS,
    lastSuccessAt: null,
    lastError: 'DNS non résolu dans le sandbox (www.beac.int: no such host)',
    createdAt: SEED_TS,
    updatedAt: SEED_TS,
  },
];

export const DEFAULT_ECONOMIC_NEWS_SETTINGS: EconomicNewsSettings = {
  displayTimezone: 'Africa/Brazzaville',
  prioritizeCongoBrazzaville: true,
  // Mandatory rule: unverified or newly collected items stay in admin pending_review before publication.
  requireManualValidationBeforePublish: true,
  dailyScheduleCron: '0 5 * * *', // 06:00 Africa/Brazzaville (UTC+1)
  maxArticlesPerRun: 30,
  maxFetchBytesPerSource: 1_500_000,
  fetchTimeoutMs: 10_000,
  summarizationEnabled: false, // Enabled in Phase 4 once collector & Gemini summarizer are approved
  dailyNotificationsEnabled: true,
  updatedAt: SEED_TS,
};

export function createEmptyStats(): EconomicNewsStats {
  return {
    totalViews: 0,
    viewsByArticleId: {},
    viewsByCountryId: {},
    viewsByCategoryId: {},
    updatedAt: SEED_TS,
  };
}

export function getCountryPriority(countryId: string): number {
  const match = ECONOMIC_NEWS_COUNTRIES.find((c) => c.id === countryId);
  return match ? match.priority : 99;
}

export function getCountryName(countryId: string): string {
  return ECONOMIC_NEWS_COUNTRIES.find((c) => c.id === countryId)?.name ?? countryId;
}

export function getCategoryName(categoryId: string): string {
  return ECONOMIC_NEWS_CATEGORIES.find((c) => c.id === categoryId)?.name ?? categoryId;
}

/**
 * Guarantees Congo-Brazzaville appears first, followed by important items and newest publication date.
 */
export function sortNewsByPriority<
  T extends Pick<EconomicNewsArticle | EconomicNewsArticleIndexItem, 'countryId' | 'isImportant' | 'originalPublishedAt'>,
>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const pDiff = getCountryPriority(a.countryId) - getCountryPriority(b.countryId);
    if (pDiff !== 0) return pDiff;
    if (a.isImportant !== b.isImportant) return a.isImportant ? -1 : 1;
    const tA = Date.parse(a.originalPublishedAt) || 0;
    const tB = Date.parse(b.originalPublishedAt) || 0;
    return tB - tA;
  });
}

export function toArticleIndexItem(article: EconomicNewsArticle): EconomicNewsArticleIndexItem {
  return {
    id: article.id,
    simplifiedTitle: article.simplifiedTitle,
    originalTitle: article.originalTitle,
    countryId: article.countryId,
    cityOrRegion: article.cityOrRegion,
    categoryId: article.categoryId,
    originalPublishedAt: article.originalPublishedAt,
    collectedAt: article.collectedAt,
    sourceId: article.sourceId,
    sourceName: article.sourceName,
    originalUrl: article.originalUrl,
    quickSummary: article.quickSummary,
    verificationStatus: article.verificationStatus,
    publicationStatus: article.publicationStatus,
    isImportant: article.isImportant,
    fingerprint: article.fingerprint,
  };
}

export function formatDateBrazzaville(isoDate: string): string {
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return isoDate;
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: ECONOMIC_NEWS_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(parsed));
}

export function getBrazzavilleDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ECONOMIC_NEWS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}
