import {
  createEmptyStats,
  DEFAULT_ECONOMIC_NEWS_SETTINGS,
  INITIAL_ECONOMIC_NEWS_SOURCES,
  sortNewsByPriority,
  toArticleIndexItem,
} from './constants';
import {
  buildArticleKvKey,
  ECONOMIC_NEWS_KV_KEYS,
  type EconomicNewsArticle,
  type EconomicNewsArticleIndexItem,
  type EconomicNewsCategoryId,
  type EconomicNewsCollectionLog,
  type EconomicNewsCountryId,
  type EconomicNewsDailyEdition,
  type EconomicNewsKvNamespaceLike,
  type EconomicNewsSettings,
  type EconomicNewsSource,
  type EconomicNewsStats,
  type EconomicNewsStorageAdapter,
} from './types';

const MAX_LOGS_KEPT = 100;
const MAX_EDITIONS_KEPT = 90;

async function readJson<T>(
  kv: EconomicNewsKvNamespaceLike,
  key: string,
  fallback: T,
): Promise<T> {
  const raw = await kv.get(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Edge-safe Cloudflare KV storage adapter for 2i Economic News.
 * Contains zero Node.js built-ins so it bundles cleanly into Cloudflare Workers.
 * Must only be instantiated when a real ECONOMIC_NEWS_KV binding is present.
 */
export function createCloudflareKvEconomicNewsStorage(
  kv: EconomicNewsKvNamespaceLike,
): EconomicNewsStorageAdapter {
  const listArticleIndex = async (): Promise<EconomicNewsArticleIndexItem[]> => {
    const items = await readJson<EconomicNewsArticleIndexItem[]>(
      kv,
      ECONOMIC_NEWS_KV_KEYS.articlesIndex,
      [],
    );
    return sortNewsByPriority(items);
  };

  const getArticleById = async (id: string): Promise<EconomicNewsArticle | null> => {
    return readJson<EconomicNewsArticle | null>(kv, buildArticleKvKey(id), null);
  };

  const saveArticle = async (article: EconomicNewsArticle): Promise<void> => {
    await kv.put(buildArticleKvKey(article.id), JSON.stringify(article));
    const currentIndex = await readJson<EconomicNewsArticleIndexItem[]>(
      kv,
      ECONOMIC_NEWS_KV_KEYS.articlesIndex,
      [],
    );
    const nextItem = toArticleIndexItem(article);
    const existingIdx = currentIndex.findIndex((i) => i.id === article.id);
    if (existingIdx >= 0) {
      currentIndex[existingIdx] = nextItem;
    } else {
      currentIndex.push(nextItem);
    }
    await kv.put(
      ECONOMIC_NEWS_KV_KEYS.articlesIndex,
      JSON.stringify(sortNewsByPriority(currentIndex)),
    );
  };

  const deleteArticle = async (id: string): Promise<void> => {
    if (kv.delete) {
      await kv.delete(buildArticleKvKey(id));
    }
    const currentIndex = await readJson<EconomicNewsArticleIndexItem[]>(
      kv,
      ECONOMIC_NEWS_KV_KEYS.articlesIndex,
      [],
    );
    const filtered = currentIndex.filter((i) => i.id !== id);
    await kv.put(ECONOMIC_NEWS_KV_KEYS.articlesIndex, JSON.stringify(filtered));
  };

  const listSources = async (): Promise<EconomicNewsSource[]> => {
    const existing = await readJson<EconomicNewsSource[] | null>(
      kv,
      ECONOMIC_NEWS_KV_KEYS.sources,
      null,
    );
    if (existing && existing.length > 0) return existing;
    return [...INITIAL_ECONOMIC_NEWS_SOURCES];
  };

  const saveSources = async (sources: EconomicNewsSource[]): Promise<void> => {
    await kv.put(ECONOMIC_NEWS_KV_KEYS.sources, JSON.stringify(sources));
  };

  const listDailyEditions = async (): Promise<EconomicNewsDailyEdition[]> => {
    const editions = await readJson<EconomicNewsDailyEdition[]>(
      kv,
      ECONOMIC_NEWS_KV_KEYS.dailyEditions,
      [],
    );
    return editions.sort((a, b) => b.date.localeCompare(a.date));
  };

  const saveDailyEdition = async (edition: EconomicNewsDailyEdition): Promise<void> => {
    const current = await readJson<EconomicNewsDailyEdition[]>(
      kv,
      ECONOMIC_NEWS_KV_KEYS.dailyEditions,
      [],
    );
    const idx = current.findIndex((e) => e.id === edition.id);
    if (idx >= 0) current[idx] = edition;
    else current.push(edition);
    const trimmed = current
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, MAX_EDITIONS_KEPT);
    await kv.put(ECONOMIC_NEWS_KV_KEYS.dailyEditions, JSON.stringify(trimmed));
  };

  const listCollectionLogs = async (limit = 50): Promise<EconomicNewsCollectionLog[]> => {
    const logs = await readJson<EconomicNewsCollectionLog[]>(
      kv,
      ECONOMIC_NEWS_KV_KEYS.collectionLogs,
      [],
    );
    return logs.slice(0, Math.max(1, Math.min(limit, MAX_LOGS_KEPT)));
  };

  const appendCollectionLog = async (log: EconomicNewsCollectionLog): Promise<void> => {
    const current = await readJson<EconomicNewsCollectionLog[]>(
      kv,
      ECONOMIC_NEWS_KV_KEYS.collectionLogs,
      [],
    );
    const next = [log, ...current].slice(0, MAX_LOGS_KEPT);
    await kv.put(ECONOMIC_NEWS_KV_KEYS.collectionLogs, JSON.stringify(next));
  };

  const getSettings = async (): Promise<EconomicNewsSettings> => {
    const saved = await readJson<Partial<EconomicNewsSettings> | null>(
      kv,
      ECONOMIC_NEWS_KV_KEYS.settings,
      null,
    );
    if (!saved) return { ...DEFAULT_ECONOMIC_NEWS_SETTINGS };
    return { ...DEFAULT_ECONOMIC_NEWS_SETTINGS, ...saved };
  };

  const saveSettings = async (settings: EconomicNewsSettings): Promise<void> => {
    await kv.put(ECONOMIC_NEWS_KV_KEYS.settings, JSON.stringify(settings));
  };

  const getStats = async (): Promise<EconomicNewsStats> => {
    return readJson<EconomicNewsStats>(
      kv,
      ECONOMIC_NEWS_KV_KEYS.stats,
      createEmptyStats(),
    );
  };

  const incrementArticleView = async (
    articleId: string,
    countryId: EconomicNewsCountryId,
    categoryId: EconomicNewsCategoryId,
  ): Promise<void> => {
    const stats = await getStats();
    stats.totalViews += 1;
    stats.viewsByArticleId[articleId] = (stats.viewsByArticleId[articleId] ?? 0) + 1;
    stats.viewsByCountryId[countryId] = (stats.viewsByCountryId[countryId] ?? 0) + 1;
    stats.viewsByCategoryId[categoryId] = (stats.viewsByCategoryId[categoryId] ?? 0) + 1;
    stats.updatedAt = new Date().toISOString();
    await kv.put(ECONOMIC_NEWS_KV_KEYS.stats, JSON.stringify(stats));
  };

  return {
    backendName: 'cloudflare-kv',
    isPersistentCloudStorage: true,
    listArticleIndex,
    getArticleById,
    saveArticle,
    deleteArticle,
    listSources,
    saveSources,
    listDailyEditions,
    saveDailyEdition,
    listCollectionLogs,
    appendCollectionLog,
    getSettings,
    saveSettings,
    getStats,
    incrementArticleView,
  };
}
