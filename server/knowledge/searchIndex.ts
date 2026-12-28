import type { KnowledgeItem } from './types.ts';

export interface IndexedKnowledgeEntry {
  item: KnowledgeItem;
  normalizedTitle: string;
  normalizedChapter: string;
  normalizedBody: string;
  normalizedFullText: string;
  titleTokens: string[];
  titleStems: Set<string>;
  chapterStems: Set<string>;
  bodyStems: Set<string>;
  allStems: Set<string>;
  indexedAt: string;
}

export interface SearchIndexError {
  itemId: string;
  code: string;
  title: string;
  message: string;
  occurredAt: string;
}

export interface SearchIndexDiagnostics {
  indexedCount: number;
  lastSyncAt: string | null;
  lastPublicationAt: string | null;
  errors: SearchIndexError[];
  queryCacheVersion: number;
  engineStatus: 'operational' | 'degraded';
}

/** Stop words stripped ONLY during bag-of-words token extraction (never from raw phrases) */
export const FRENCH_STOP_WORDS = new Set([
  'le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'd', 'l', 'et', 'ou', 'mais',
  'donc', 'or', 'ni', 'car', 'est', 'sont', 'etre', 'avoir', 'a', 'au', 'aux',
  'en', 'dans', 'par', 'pour', 'sur', 'avec', 'sans', 'sous', 'vers', 'chez',
  'que', 'qui', 'quoi', 'dont', 'quand', 'comment', 'pourquoi', 'quel',
  'quelle', 'quels', 'quelles', 'ce', 'cet', 'cette', 'ces', 'mon', 'ton', 'son',
  'ma', 'ta', 'sa', 'mes', 'tes', 'ses', 'nous', 'vous', 'ils', 'elles', 'je',
  'tu', 'il', 'elle', 'on', 'me', 'te', 'se', 'moi', 'toi', 'lui', 'leur', 'y',
  'c', 's', 'n', 'm', 't', 'j', 'qu', 'pas', 'ne', 'plus', 'tres', 'bien',
  'fait', 'faire', 'peux', 'peut', 'veux', 'explique', 'expliquer', 'expliquez',
  'donne', 'donner', 'donnez', 'calcule', 'calculer', 'montre', 'montrer',
  'definir', 'definis', 'definition', 'difference', 'entre', 'cest', 'estce',
  'parle', 'parler', 'dis', 'dire', 'silt', 'svp', 'bonjour', 'salut', 'merci',
  'aide', 'aider', 'cours', 'question', 'notion', 'concept', 'sujet', 'theme',
  'signifie', 'veut', 'savoir', 'comprendre', 'resume', 'resumer', 'presente',
  'fonctionne', 'fonctionner', 'fonctionnement', 'marche', 'permet', 'permettre',
  'utilise', 'utiliser', 'sert', 'servent', 'existe', 'presenter', 'applique',
]);

export function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, ' ')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(raw: string): string[] {
  return normalizeText(raw)
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !FRENCH_STOP_WORDS.has(tok));
}

export function lightStem(token: string): string {
  if (token.length <= 4) return token;
  return token
    .replace(/(ements|ement|ations|ation|ites|ite|eurs|eur|euses|euse|ions|ion|aux|es|s)$/, '')
    .trim();
}

export function isItemPublished(item: KnowledgeItem): boolean {
  if (item.lifecycleStatus) {
    return item.lifecycleStatus === 'published';
  }
  return item.status === 'valide';
}

function buildSearchableTextBlob(item: KnowledgeItem): {
  title: string;
  chapter: string;
  body: string;
  fullText: string;
} {
  const formulaParts = (item.formulas ?? []).map((f) => `${f.label} ${f.latex} ${f.notes ?? ''}`);
  const variableParts = (item.variables ?? []).map((v) => `${v.symbol} ${v.meaning} ${v.unit ?? ''}`);
  const exampleParts = (item.practicalExamples ?? []).map(
    (ex) => `${ex.title} ${ex.scenario} ${ex.solution}`,
  );
  const exerciseParts = (item.exercises ?? []).map((ex) => `${ex.statement} ${ex.solution}`);

  const body = [
    item.definition,
    item.detailedExplanation,
    item.importance ?? '',
    ...(item.applications ?? []),
    ...(item.advantages ?? []),
    ...(item.disadvantages ?? []),
    ...formulaParts,
    ...variableParts,
    ...exampleParts,
    ...exerciseParts,
    ...(item.corrections ?? []),
    ...(item.synonyms ?? []),
    ...(item.technicalTerms ?? []),
  ]
    .filter(Boolean)
    .join(' ');

  const title = item.title ?? '';
  const chapter = item.chapter ?? '';

  return {
    title,
    chapter,
    body,
    fullText: `${title} ${chapter} ${body}`.trim(),
  };
}

/**
 * Single in-process live search index synchronized directly from the central store.
 * - Contains ONLY `published` knowledge items.
 * - Immediately updated on publish, update, new version, archive, or admin reindex.
 * - Zero server restart required.
 * - Invalidates query cache counter on every mutation.
 */
export class CentralSearchIndex {
  private readonly entries = new Map<string, IndexedKnowledgeEntry>();
  private readonly errors = new Map<string, SearchIndexError>();
  private lastSyncAt: string | null = null;
  private lastPublicationAt: string | null = null;
  private queryCacheVersion = 1;

  indexItem(item: KnowledgeItem): { ok: boolean; indexedAt?: string; error?: string } {
    if (!isItemPublished(item)) {
      this.removeItem(item.id);
      return {
        ok: false,
        error: `Indexation refusée : le statut « ${item.lifecycleStatus ?? item.status} » n'est pas published.`,
      };
    }

    try {
      const titleClean = (item.title ?? '').trim();
      const defClean = (item.definition ?? '').trim();
      if (!titleClean || !defClean) {
        throw new Error('Contenu incomplet : titre et définition obligatoires pour l’indexation.');
      }

      const blob = buildSearchableTextBlob(item);
      const normalizedTitle = normalizeText(blob.title);
      const normalizedChapter = normalizeText(blob.chapter);
      const normalizedBody = normalizeText(blob.body);
      const normalizedFullText = normalizeText(blob.fullText);

      const titleTokens = tokenize(blob.title);
      const titleStems = new Set(titleTokens.map(lightStem));
      const chapterStems = new Set(tokenize(blob.chapter).map(lightStem));
      const bodyStems = new Set(tokenize(blob.body).map(lightStem));
      const allStems = new Set([...titleStems, ...chapterStems, ...bodyStems]);

      const now = new Date().toISOString();
      this.entries.set(item.id, {
        item: { ...item },
        normalizedTitle,
        normalizedChapter,
        normalizedBody,
        normalizedFullText,
        titleTokens,
        titleStems,
        chapterStems,
        bodyStems,
        allStems,
        indexedAt: now,
      });

      this.errors.delete(item.id);
      this.lastSyncAt = now;
      if (item.publishedAt && (!this.lastPublicationAt || item.publishedAt > this.lastPublicationAt)) {
        this.lastPublicationAt = item.publishedAt;
      }
      this.queryCacheVersion += 1;

      return { ok: true, indexedAt: now };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erreur interne d'indexation.";
      const now = new Date().toISOString();
      this.errors.set(item.id, {
        itemId: item.id,
        code: item.code,
        title: item.title,
        message,
        occurredAt: now,
      });
      this.entries.delete(item.id);
      this.lastSyncAt = now;
      this.queryCacheVersion += 1;
      return { ok: false, error: message };
    }
  }

  removeItem(itemId: string): void {
    const hadEntry = this.entries.delete(itemId);
    const hadError = this.errors.delete(itemId);
    if (hadEntry || hadError) {
      this.lastSyncAt = new Date().toISOString();
      this.queryCacheVersion += 1;
    }
  }

  rebuildAll(items: KnowledgeItem[]): {
    indexedCount: number;
    errorCount: number;
    indexedIds: Set<string>;
    errorsById: Map<string, string>;
  } {
    this.entries.clear();
    this.errors.clear();
    const indexedIds = new Set<string>();
    const errorsById = new Map<string, string>();
    let latestPublished: string | null = null;

    for (const item of items) {
      if (!isItemPublished(item)) continue;
      const result = this.indexItem(item);
      if (result.ok) {
        indexedIds.add(item.id);
        if (item.publishedAt && (!latestPublished || item.publishedAt > latestPublished)) {
          latestPublished = item.publishedAt;
        }
      } else if (result.error) {
        errorsById.set(item.id, result.error);
      }
    }

    const now = new Date().toISOString();
    this.lastSyncAt = now;
    if (latestPublished) this.lastPublicationAt = latestPublished;
    this.queryCacheVersion += 1;

    return {
      indexedCount: this.entries.size,
      errorCount: this.errors.size,
      indexedIds,
      errorsById,
    };
  }

  hasItem(itemId: string): boolean {
    return this.entries.has(itemId);
  }

  getEntry(itemId: string): IndexedKnowledgeEntry | null {
    return this.entries.get(itemId) ?? null;
  }

  getAllPublishedEntries(): IndexedKnowledgeEntry[] {
    return Array.from(this.entries.values());
  }

  bumpCacheVersion(): void {
    this.lastSyncAt = new Date().toISOString();
    this.queryCacheVersion += 1;
  }

  getDiagnostics(): SearchIndexDiagnostics {
    const errors = Array.from(this.errors.values()).sort((a, b) =>
      b.occurredAt.localeCompare(a.occurredAt),
    );
    return {
      indexedCount: this.entries.size,
      lastSyncAt: this.lastSyncAt,
      lastPublicationAt: this.lastPublicationAt,
      errors,
      queryCacheVersion: this.queryCacheVersion,
      engineStatus: errors.length > 0 ? 'degraded' : 'operational',
    };
  }
}

export const centralSearchIndex = new CentralSearchIndex();
