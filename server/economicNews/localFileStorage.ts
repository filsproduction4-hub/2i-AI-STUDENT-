import fs from 'node:fs';
import path from 'node:path';
import {
  createEmptyStats,
  DEFAULT_ECONOMIC_NEWS_SETTINGS,
  INITIAL_ECONOMIC_NEWS_SOURCES,
  sortNewsByPriority,
  toArticleIndexItem,
} from './constants.ts';
import type {
  EconomicNewsArticle,
  EconomicNewsArticleIndexItem,
  EconomicNewsCategoryId,
  EconomicNewsCollectionLog,
  EconomicNewsCountryId,
  EconomicNewsDailyEdition,
  EconomicNewsSettings,
  EconomicNewsSource,
  EconomicNewsStats,
  EconomicNewsStorageAdapter,
} from './types.ts';

interface LocalEconomicNewsStoreData {
  articles: Record<string, EconomicNewsArticle>;
  sources: EconomicNewsSource[];
  dailyEditions: EconomicNewsDailyEdition[];
  collectionLogs: EconomicNewsCollectionLog[];
  settings: EconomicNewsSettings;
  stats: EconomicNewsStats;
}

const MAX_LOGS_KEPT = 100;
const MAX_EDITIONS_KEPT = 90;

function createEmptyLocalStore(): LocalEconomicNewsStoreData {
  return {
    articles: {},
    sources: [...INITIAL_ECONOMIC_NEWS_SOURCES],
    dailyEditions: [],
    collectionLogs: [],
    settings: { ...DEFAULT_ECONOMIC_NEWS_SETTINGS },
    stats: createEmptyStats(),
  };
}

/**
 * Isolated Node.js local file storage adapter used ONLY in local/dev environments
 * when Cloudflare ECONOMIC_NEWS_KV is not available.
 * Never reads or writes server/data/2i-store.json.
 */
export function createLocalFileEconomicNewsStorage(
  customFilePath?: string,
): EconomicNewsStorageAdapter {
  const filePath =
    customFilePath ?? path.resolve(process.cwd(), 'server', 'data', 'economic-news-store.json');

  const readStore = (): LocalEconomicNewsStoreData => {
    try {
      if (!fs.existsSync(filePath)) return createEmptyLocalStore();
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<LocalEconomicNewsStoreData>;
      return {
        articles: raw.articles ?? {},
        sources:
          raw.sources && raw.sources.length > 0
            ? raw.sources
            : [...INITIAL_ECONOMIC_NEWS_SOURCES],
        dailyEditions: raw.dailyEditions ?? [],
        collectionLogs: raw.collectionLogs ?? [],
        settings: { ...DEFAULT_ECONOMIC_NEWS_SETTINGS, ...(raw.settings ?? {}) },
        stats: raw.stats ?? createEmptyStats(),
      };
    } catch {
      return createEmptyLocalStore();
    }
  };

  const writeStore = (data: LocalEconomicNewsStoreData): void => {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  };

  return {
    backendName: 'local-json-dev',
    isPersistentCloudStorage: false,
    async listArticleIndex(): Promise<EconomicNewsArticleIndexItem[]> {
      const store = readStore();
      return sortNewsByPriority(Object.values(store.articles).map(toArticleIndexItem));
    },
    async getArticleById(id: string): Promise<EconomicNewsArticle | null> {
      const store = readStore();
      return store.articles[id] ?? null;
    },
    async saveArticle(article: EconomicNewsArticle): Promise<void> {
      const store = readStore();
      store.articles[article.id] = article;
      writeStore(store);
    },
    async deleteArticle(id: string): Promise<void> {
      const store = readStore();
      delete store.articles[id];
      writeStore(store);
    },
    async listSources(): Promise<EconomicNewsSource[]> {
      return readStore().sources;
    },
    async saveSources(sources: EconomicNewsSource[]): Promise<void> {
      const store = readStore();
      store.sources = sources;
      writeStore(store);
    },
    async listDailyEditions(): Promise<EconomicNewsDailyEdition[]> {
      return readStore().dailyEditions.sort((a, b) => b.date.localeCompare(a.date));
    },
    async saveDailyEdition(edition: EconomicNewsDailyEdition): Promise<void> {
      const store = readStore();
      const idx = store.dailyEditions.findIndex((e) => e.id === edition.id);
      if (idx >= 0) store.dailyEditions[idx] = edition;
      else store.dailyEditions.push(edition);
      store.dailyEditions = store.dailyEditions
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, MAX_EDITIONS_KEPT);
      writeStore(store);
    },
    async listCollectionLogs(limit = 50): Promise<EconomicNewsCollectionLog[]> {
      return readStore().collectionLogs.slice(0, Math.max(1, Math.min(limit, MAX_LOGS_KEPT)));
    },
    async appendCollectionLog(log: EconomicNewsCollectionLog): Promise<void> {
      const store = readStore();
      store.collectionLogs = [log, ...store.collectionLogs].slice(0, MAX_LOGS_KEPT);
      writeStore(store);
    },
    async getSettings(): Promise<EconomicNewsSettings> {
      return readStore().settings;
    },
    async saveSettings(settings: EconomicNewsSettings): Promise<void> {
      const store = readStore();
      store.settings = settings;
      writeStore(store);
    },
    async getStats(): Promise<EconomicNewsStats> {
      return readStore().stats;
    },
    async incrementArticleView(
      articleId: string,
      countryId: EconomicNewsCountryId,
      categoryId: EconomicNewsCategoryId,
    ): Promise<void> {
      const store = readStore();
      store.stats.totalViews += 1;
      store.stats.viewsByArticleId[articleId] =
        (store.stats.viewsByArticleId[articleId] ?? 0) + 1;
      store.stats.viewsByCountryId[countryId] =
        (store.stats.viewsByCountryId[countryId] ?? 0) + 1;
      store.stats.viewsByCategoryId[categoryId] =
        (store.stats.viewsByCategoryId[categoryId] ?? 0) + 1;
      store.stats.updatedAt = new Date().toISOString();
      writeStore(store);
    },
  };
}
