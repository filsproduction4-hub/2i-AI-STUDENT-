import { apiUrl } from '../../services/apiConfig';
import type {
  EconomicNewsArticleDetail,
  EconomicNewsArticleSummary,
  EconomicNewsCategorySummary,
  EconomicNewsCountrySummary,
  EconomicNewsDailyEdition,
  EconomicNewsFilterParams,
  EconomicNewsNotificationPref,
} from './types';

const NOTIFICATION_PREF_KEY = '2i-economic-news-notification-pref';

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(apiUrl(path), init);
  if (!response.ok) {
    let message = `Erreur serveur Economic News (HTTP ${response.status}).`;
    try {
      const body = (await response.json()) as { message?: string };
      if (body.message) message = body.message;
    } catch {
      // Keep default French error message
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

/**
 * Isolated public API client scaffold for 2i Economic News.
 * Endpoints will be wired in Phases 3-5 without modifying any pedagogical route.
 */
export const economicNewsClient = {
  async listPublished(
    filters: EconomicNewsFilterParams = {},
  ): Promise<{ items: EconomicNewsArticleSummary[] }> {
    const params = new URLSearchParams();
    if (filters.country) params.set('country', filters.country);
    if (filters.category) params.set('category', filters.category);
    if (filters.date) params.set('date', filters.date);
    if (filters.sourceId) params.set('sourceId', filters.sourceId);
    if (filters.q?.trim()) params.set('q', filters.q.trim());
    const qs = params.toString();
    return fetchJson(`/api/economic-news${qs ? `?${qs}` : ''}`);
  },

  async getById(id: string): Promise<{ article: EconomicNewsArticleDetail }> {
    return fetchJson(`/api/economic-news/${encodeURIComponent(id)}`);
  },

  async listCountries(): Promise<{ countries: EconomicNewsCountrySummary[] }> {
    return fetchJson('/api/economic-news/countries');
  },

  async listCategories(): Promise<{ categories: EconomicNewsCategorySummary[] }> {
    return fetchJson('/api/economic-news/categories');
  },

  async getLatestDailyEdition(): Promise<{ edition: EconomicNewsDailyEdition | null }> {
    return fetchJson('/api/economic-news/daily-edition');
  },
};

/**
 * Lightweight, free, duplicate-free local notification preference helper (V1).
 * Never triggers duplicate notifications for the same daily edition ID.
 */
export function loadNewsNotificationPref(): EconomicNewsNotificationPref {
  try {
    const raw = window.localStorage.getItem(NOTIFICATION_PREF_KEY);
    if (!raw) return { enabled: true, lastNotifiedEditionId: null };
    const parsed = JSON.parse(raw) as Partial<EconomicNewsNotificationPref>;
    return {
      enabled: parsed.enabled !== false,
      lastNotifiedEditionId:
        typeof parsed.lastNotifiedEditionId === 'string' ? parsed.lastNotifiedEditionId : null,
    };
  } catch {
    return { enabled: true, lastNotifiedEditionId: null };
  }
}

export function saveNewsNotificationPref(pref: EconomicNewsNotificationPref): void {
  try {
    window.localStorage.setItem(NOTIFICATION_PREF_KEY, JSON.stringify(pref));
  } catch {
    // Ignore restricted storage contexts
  }
}

export function shouldNotifyNewEdition(
  edition: EconomicNewsDailyEdition | null,
  pref: EconomicNewsNotificationPref = loadNewsNotificationPref(),
): boolean {
  if (!pref.enabled || !edition || edition.status !== 'published') return false;
  if (edition.verifiedCount <= 0 || edition.articleIds.length === 0) return false;
  return pref.lastNotifiedEditionId !== edition.id;
}

export function markEditionNotified(editionId: string): void {
  const pref = loadNewsNotificationPref();
  saveNewsNotificationPref({ ...pref, lastNotifiedEditionId: editionId });
}
