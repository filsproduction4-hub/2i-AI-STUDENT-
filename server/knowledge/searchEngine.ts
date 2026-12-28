import { getDomainName, getSubdomainName } from './domains.ts';
import {
  isItemPublished,
  lightStem,
  normalizeText,
  tokenize,
  type IndexedKnowledgeEntry,
} from './searchIndex.ts';
import type {
  CoverageStatus,
  DomainNode,
  KnowledgeCitation,
  KnowledgeItem,
  KnowledgeSearchMatch,
  KnowledgeSearchResult,
  SearchMode,
  VectorIndexAdapter,
} from './types.ts';

export { normalizeText } from './searchIndex.ts';

/**
 * Optional embedding provider interface (for future Cloudflare Vectorize + Gemini Embeddings).
 * When absent/unconnected, the engine transparently runs in `hybrid_lexical_graph` mode.
 */
export interface EmbeddingProvider {
  readonly modelName: string;
  embedText(text: string): Promise<number[] | null>;
}

const OUT_OF_DOMAIN_KEYWORDS = [
  'recette', 'cuisine', 'riz', 'gateau', 'pizza', 'football', 'match', 'score',
  'tennis', 'basketball', 'film', 'serie', 'musique', 'chanson', 'acteur',
  'meteo', 'pluie', 'voyage', 'hotel', 'restaurant', 'jeu video', 'horoscope',
  'astrologie', 'medicament', 'maladie', 'symptome', 'douleur', 'sport',
  'poeme', 'blague', 'histoire de france', 'dinosaure', 'planete',
  'photosynthese', 'chlorophylle', 'biologie', 'plante', 'cellule', 'adn',
  'chimie', 'molecule', 'atome', 'physique', 'gravite', 'volcan', 'seisme',
  'astronomie', 'galaxie', 'etoile', 'geographie', 'capitale', 'mammifere',
];

const DOMAIN_SIGNAL_KEYWORDS: Record<string, string[]> = {
  banque: [
    'banque', 'bancaire', 'credit', 'credit documentaire', 'credoc', 'pret',
    'emprunt', 'mensualite', 'annuite', 'amortissement', 'tableau amortissement',
    'epargne', 'compte', 'depot', 'cheque', 'virement', 'carte',
    'bale', 'lcr', 'nsfr', 'cet1', 'titrisation', 'decouvert', 'interet simple',
    'banque centrale', 'taux directeur', 'kyc', 'lcb', 'iban', 'escompte',
    'lettre de credit', 'caution bancaire', 'echeancier', 'monnaie',
  ],
  finance: [
    'finance', 'financier', 'financiere', 'bilan', 'van', 'tri', 'npv', 'irr',
    'bfr', 'frng', 'caf', 'autofinancement', 'capacite autofinancement',
    'tresorerie', 'cash flow', 'actualisation', 'capitalisation',
    'investissement', 'action', 'obligation', 'bourse', 'marche', 'dividende',
    'wacc', 'medaf', 'capm', 'black scholes', 'option', 'derive', 'ratio',
    'rentabilite', 'valorisation', 'ebitda', 'portefeuille', 'sharpe', 'ebe',
  ],
  assurance: [
    'assurance', 'assureur', 'assure', 'prime', 'prime pure', 'prime commerciale',
    'prime totale', 'cotisation', 'sinistre', 'indemnite', 'indemnitaire',
    'franchise', 'police', 'souscripteur', 'mutualisation', 'alea moral',
    'antiselection', 'actuariat', 'reassurance', 'solvabilite', 'automobile',
    'incendie', 'vie', 'rente', 'viagere', 'provision technique', 'chargement',
    'dommage', 'responsabilite civile', 'risques divers', 'risque divers',
    'assurance vol', 'vol', 'effraction', 'degat des eaux', 'degats des eaux',
    'bris de glaces', 'bris de glace', 'betail', 'mortalite du betail',
    'multirisque', 'avenant',
  ],
};

/** Terms that are polysemic or too vague without domain context */
const AMBIGUOUS_STANDALONE_TERMS = new Set([
  'taux', 'risque', 'marge', 'contrat', 'capital', 'valeur', 'rendement',
  'commission', 'frais', 'couverture', 'garantie', 'charge', 'provision',
  'solde', 'flux', 'seuil', 'cout', 'indice', 'terme', 'clause',
]);

/** Terms indicating that a question asks for details likely beyond a summary fiche */
const DEEP_GAP_SIGNALS: Array<{ triggerPhrases: string[]; description: string }> = [
  {
    triggerPhrases: ['normatif', 'normatifs', 'secteur', 'sectoriel', 'industrie', 'bareme', 'comparatif sectoriel'],
    description: 'les ratios normatifs comparatifs par secteur industriel',
  },
  {
    triggerPhrases: ['fiscal', 'fiscalite', 'impot', 'tva'],
    description: 'le traitement fiscal détaillé',
  },
  {
    triggerPhrases: ['jurisprudence', 'article de loi', 'decret', 'cima'],
    description: 'les références réglementaires ou articles de loi précis',
  },
];

/** Concept names known to be in-domain even when NOT in the library (for partial detection) */
const UNKNOWN_FINANCE_CONCEPTS = [
  'black scholes',
  'black-scholes',
  'var',
  'value at risk',
  'monte carlo',
  'capm',
  'medaf',
  'wacc',
  'cout du capital',
  'ebitda',
  'sharpe',
  'duration',
  'convexite',
  'bale iii',
  'solvabilite ii',
  'delta hedging',
  'swaps',
  'taux forward',
];

/** Formats ISO date strictly as DD-MM-YYYY for mandatory Source : mod/[name]/[DD-MM-YYYY] */
export function formatPublicationDate(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const year = d.getUTCFullYear();
  return `${day}-${month}-${year}`;
}

/**
 * Returns exact mandatory source attribution ONLY when valid moderator & publication date exist.
 * Never invents or falls back to author name when moderator metadata is absent.
 */
export function formatSourceAttribution(item: KnowledgeItem): string | undefined {
  const moderator = item.moderatorName?.trim();
  const formattedDate = formatPublicationDate(item.publishedAt);
  if (!moderator || !formattedDate) return undefined;
  return `Source : mod/${moderator}/${formattedDate}`;
}

function isSimpleGreeting(queryNorm: string): boolean {
  const greetingPattern =
    /^(salut|bonjour|bonsoir|hello|hi|coucou|yo|ca va|comment vas tu|merci|au revoir)(\s+fils|\s+2i|\s+ia|\s+prof|\s+mentor)?$/;
  return greetingPattern.test(queryNorm);
}

function matchesWholePhrase(haystack: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s|-)${escaped}s?(?:$|\\s|-)`).test(haystack);
}

function extractDefinitionSubject(queryNorm: string): string | null {
  const patterns = [
    /^(?:c est quoi|qu est ce qu(?:e| un| une)?|que signifie|que veut dire)\s+(?:la|le|les|l|un|une|des)?\s*(.+)$/,
    /^(?:donne moi|donner|donnez moi|donne|explique moi|expliquer|explique|expliquez|definis moi|definis|definir|parle moi de|parler de|presente moi)\s+(?:la|le|les|l|un|une|des)?\s*(?:definition de |notion de |concept de )?(?:la|le|les|l|un|une|des)?\s*(.+)$/,
  ];
  for (const re of patterns) {
    const m = queryNorm.match(re);
    if (m?.[1]) {
      return m[1].trim();
    }
  }
  return null;
}

export function formatDomainList(domains: DomainNode[]): string {
  const active = domains.filter((d) => d.active !== false).map((d) => d.name.trim()).filter(Boolean);
  if (active.length === 0) return 'Banque, Finance et Assurance';
  if (active.length === 1) return active[0];
  return `${active.slice(0, -1).join(', ')} et ${active[active.length - 1]}`;
}

function buildDynamicDomainSignals(
  activeDomains: DomainNode[],
  publishedEntries: IndexedKnowledgeEntry[],
): Map<string, Array<{ phrase: string; weight: number }>> {
  const map = new Map<string, Array<{ phrase: string; weight: number }>>();

  for (const domain of activeDomains) {
    const signals = new Map<string, number>();
    const addSignal = (raw: string, weight: number) => {
      const norm = normalizeText(raw);
      if (!norm || norm.length < 2) return;
      const prev = signals.get(norm) ?? 0;
      if (weight > prev) signals.set(norm, weight);
    };

    // Preserve rich default lexicon for core BFA domains if present
    for (const kw of DOMAIN_SIGNAL_KEYWORDS[domain.id] ?? []) {
      const normKw = normalizeText(kw);
      addSignal(normKw, normKw.includes(' ') ? 2.2 : 1.0);
    }

    // Dynamic signals from Domain name, code, description, subdomains, and chapters
    addSignal(domain.name, 2.5);
    if (domain.code && domain.code.length >= 2) {
      addSignal(domain.code, 1.2);
    }
    for (const tok of tokenize(domain.name)) {
      if (tok.length >= 3) addSignal(tok, 1.3);
    }
    for (const tok of tokenize(domain.description)) {
      if (tok.length >= 4) addSignal(tok, 0.9);
    }
    for (const sub of domain.subdomains ?? []) {
      addSignal(sub.name, 2.0);
      for (const tok of tokenize(sub.name)) {
        if (tok.length >= 4) addSignal(tok, 1.0);
      }
    }
    for (const ch of domain.chapters ?? []) {
      addSignal(ch.name, 2.0);
      for (const tok of tokenize(ch.name)) {
        if (tok.length >= 4) addSignal(tok, 1.0);
      }
    }

    // Dynamic signals from published knowledge items belonging to this domain
    for (const entry of publishedEntries) {
      if (entry.item.domainId !== domain.id) continue;
      addSignal(entry.item.title, 2.2);
      if (entry.item.chapter) addSignal(entry.item.chapter, 1.8);
      for (const syn of entry.item.synonyms ?? []) addSignal(syn, 1.8);
      for (const term of entry.item.technicalTerms ?? []) addSignal(term, 1.6);
      for (const tok of entry.titleTokens) {
        if (tok.length >= 4) addSignal(tok, 1.0);
      }
    }

    map.set(
      domain.id,
      Array.from(signals.entries()).map(([phrase, weight]) => ({ phrase, weight })),
    );
  }

  return map;
}

function detectDomain(
  queryNorm: string,
  activeDomains: DomainNode[],
  publishedEntries: IndexedKnowledgeEntry[],
): {
  domainId: string | null;
  scores: Record<string, number>;
  isOutOfDomain: boolean;
  totalDomainScore: number;
} {
  const scores: Record<string, number> = {};
  for (const d of activeDomains) {
    scores[d.id] = 0;
  }

  const signalsByDomain = buildDynamicDomainSignals(activeDomains, publishedEntries);
  for (const [domainId, signals] of signalsByDomain.entries()) {
    for (const sig of signals) {
      if (matchesWholePhrase(queryNorm, sig.phrase)) {
        scores[domainId] = (scores[domainId] ?? 0) + sig.weight;
      }
    }
  }

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const topScore = ranked[0]?.[1] ?? 0;
  const totalDomainScore = Object.values(scores).reduce((sum, val) => sum + val, 0);
  const topDomain = topScore > 0 ? ranked[0][0] : null;

  const hasOutOfDomainHit = OUT_OF_DOMAIN_KEYWORDS.some((kw) =>
    matchesWholePhrase(queryNorm, normalizeText(kw)),
  );

  const isOutOfDomain = hasOutOfDomainHit && topScore === 0;

  return { domainId: topDomain, scores, isOutOfDomain, totalDomainScore };
}

function scoreEntry(
  entry: IndexedKnowledgeEntry,
  queryNorm: string,
  subjectNorm: string | null,
  queryTokens: string[],
  queryStems: Set<string>,
  vectorScore: number,
): KnowledgeSearchMatch | null {
  const { item, normalizedTitle, normalizedChapter, normalizedBody, normalizedFullText } = entry;
  const { titleStems, chapterStems, bodyStems, allStems } = entry;

  let lexicalScore = 0;
  let synonymScore = 0;
  let phraseScore = 0;
  const matchedTerms = new Set<string>();
  const matchedReasons: string[] = [];

  // 1. Exact title or strong phrase overlap
  if (queryNorm.length >= 4 && normalizedTitle.includes(queryNorm)) {
    phraseScore += 12;
    matchedReasons.push('Correspondance exacte sur le titre');
  } else if (normalizedTitle.length >= 5 && queryNorm.includes(normalizedTitle)) {
    phraseScore += 12;
    matchedReasons.push('Titre cité dans la question');
  } else if (subjectNorm && subjectNorm.length >= 4) {
    if (normalizedTitle === subjectNorm) {
      phraseScore += 12;
      matchedReasons.push('Correspondance exacte sur la notion demandée');
    } else if (matchesWholePhrase(normalizedTitle, subjectNorm)) {
      // Only treat subject inside title as strong match if query is truly focused on it
      phraseScore += 6.5;
      matchedTerms.add(subjectNorm);
      matchedReasons.push(`Notion « ${subjectNorm} » présente dans le titre`);
    }
  }

  // Also check explicit "definition de X" against chapter/title
  if (queryNorm.includes('definition') && normalizedChapter.includes('definition')) {
    phraseScore += 1.5;
    matchedReasons.push('Correspondance chapitre « définition »');
  }

  // 2. Synonyms & alternative formulations
  for (const syn of item.synonyms ?? []) {
    const synNorm = normalizeText(syn);
    if (!synNorm) continue;
    const isShortAcronym = synNorm.length <= 3;
    const matched = isShortAcronym
      ? new RegExp(`\\b${synNorm}\\b`).test(queryNorm)
      : queryNorm.includes(synNorm);

    if (matched) {
      synonymScore += isShortAcronym ? 6.5 : 8.5;
      matchedTerms.add(syn);
      matchedReasons.push(`Synonyme / expression reconnue : « ${syn} »`);
    } else if (synNorm.includes(' ')) {
      const synStems = tokenize(synNorm).map(lightStem);
      const overlap = synStems.filter((st) => queryStems.has(st)).length;
      if (synStems.length >= 2 && overlap === synStems.length) {
        synonymScore += 6.5;
        matchedTerms.add(syn);
        matchedReasons.push(`Formulation équivalente : « ${syn} »`);
      }
    }
  }

  // 3. Technical terms
  for (const term of item.technicalTerms ?? []) {
    const termNorm = normalizeText(term);
    if (!termNorm) continue;
    if (queryNorm.includes(termNorm)) {
      phraseScore += 4.5;
      matchedTerms.add(term);
      matchedReasons.push(`Terme technique : « ${term} »`);
    }
  }

  // 4. Token / stem lexical overlap across ALL indexed fields (title, chapter, def, detail, importance, examples, etc.)
  let matchedQueryTokens = 0;
  let matchedTitleTokens = 0;
  let matchedBodyTokens = 0;

  for (const tok of queryTokens) {
    const st = lightStem(tok);
    if (st.length < 2) continue;

    if (titleStems.has(st)) {
      lexicalScore += 3.6;
      matchedQueryTokens += 1;
      matchedTitleTokens += 1;
      matchedTerms.add(tok);
    } else if (chapterStems.has(st)) {
      lexicalScore += 2.2;
      matchedQueryTokens += 1;
      matchedTerms.add(tok);
    } else if (bodyStems.has(st)) {
      lexicalScore += 1.6;
      matchedQueryTokens += 1;
      matchedBodyTokens += 1;
      matchedTerms.add(tok);
    } else if (allStems.size > 0 && normalizedFullText.includes(st)) {
      lexicalScore += 1.1;
      matchedQueryTokens += 1;
      matchedTerms.add(tok);
    }
  }

  // Precision boost for focused natural French questions where ALL meaningful tokens match!
  // E.g. "C'est quoi la banque ?" -> ["banque"] (1/1 = 100% matched in title) -> boosted to qualify cleanly!
  // Counter-example: "Explique la titrisation de créances bancaires" -> ["titrisation","creances","bancaires"] -> 0/3 or low coverage -> NOT boosted!
  const tokenCoverageRatio =
    queryTokens.length > 0 ? matchedQueryTokens / queryTokens.length : 0;

  if (queryTokens.length === 1 && matchedTitleTokens === 1 && tokenCoverageRatio === 1) {
    lexicalScore += 2.4;
    matchedReasons.push(`Terme principal du titre : « ${queryTokens[0]} »`);
  } else if (
    queryTokens.length >= 2 &&
    tokenCoverageRatio >= 0.75 &&
    (matchedTitleTokens >= 1 || matchedBodyTokens >= 2)
  ) {
    lexicalScore += 3.0;
    matchedReasons.push(
      `Couverture lexicale élevée (${matchedQueryTokens}/${queryTokens.length} termes)`,
    );
  } else if (
    queryTokens.length >= 3 &&
    matchedBodyTokens >= 3 &&
    tokenCoverageRatio >= 0.6 &&
    normalizedBody.length > 0
  ) {
    // Handles paraphrased questions quoting multiple concepts from definition/explanation
    lexicalScore += 2.2;
    matchedReasons.push(
      `Reformulation proche du contenu (${matchedQueryTokens}/${queryTokens.length} termes)`,
    );
  }

  // Precision guard: prevent a generic 1-word title match from hijacking a multi-concept unknown query
  // (e.g. "Comment calculer le ratio prudentiel NSFR bancaire Bâle III ?" must NOT match "Initiation à la banque"!)
  const hasStrongNonGenericHit =
    synonymScore > 0 ||
    phraseScore >= 8 ||
    (queryTokens.length === 1 && matchedTitleTokens === 1);

  if (!hasStrongNonGenericHit && queryTokens.length >= 2 && tokenCoverageRatio < 0.45) {
    return null;
  }

  // 5. Optional semantic vector similarity (when Vectorize / embeddings are connected)
  const weightedVector = vectorScore > 0 ? vectorScore * 12 : 0;
  if (vectorScore >= 0.72) {
    matchedReasons.push(`Similarité vectorielle (${Math.round(vectorScore * 100)} %)`);
  }

  const totalScore = lexicalScore + synonymScore + phraseScore + weightedVector;
  if (totalScore <= 0) return null;

  return {
    item,
    score: Number(totalScore.toFixed(2)),
    lexicalScore: Number(lexicalScore.toFixed(2)),
    synonymScore: Number(synonymScore.toFixed(2)),
    phraseScore: Number(phraseScore.toFixed(2)),
    vectorScore: Number(vectorScore.toFixed(4)),
    relationExpanded: false,
    matchedTerms: Array.from(matchedTerms).slice(0, 8),
    matchedReasons: Array.from(new Set(matchedReasons)).slice(0, 4),
  };
}

function detectMissingAspects(
  queryNorm: string,
  primaryMatches: KnowledgeSearchMatch[],
): string[] {
  const missing = new Set<string>();

  for (const match of primaryMatches) {
    const declaredGaps = match.item.missingCoverageTopics ?? [];
    for (const gap of declaredGaps) {
      const gapStems = tokenize(gap).map(lightStem);
      const qStems = new Set(tokenize(queryNorm).map(lightStem));
      const hitCount = gapStems.filter((s) => qStems.has(s)).length;
      if (hitCount >= 2) {
        missing.add(gap);
      }
    }
  }

  for (const signal of DEEP_GAP_SIGNALS) {
    const triggered = signal.triggerPhrases.some((p) =>
      queryNorm.includes(normalizeText(p)),
    );
    if (triggered) {
      const coveredByText = primaryMatches.some((m) =>
        normalizeText(m.item.detailedExplanation).includes(normalizeText(signal.triggerPhrases[0])),
      );
      if (!coveredByText) {
        missing.add(signal.description);
      }
    }
  }

  const matchedBlob = normalizeText(
    primaryMatches
      .map(
        (m) =>
          `${m.item.title} ${(m.item.synonyms ?? []).join(' ')} ${(m.item.technicalTerms ?? []).join(' ')}`,
      )
      .join(' '),
  );
  for (const unknownConcept of UNKNOWN_FINANCE_CONCEPTS) {
    const normU = normalizeText(unknownConcept);
    if (queryNorm.includes(normU) && !matchedBlob.includes(normU)) {
      missing.add(`la notion « ${unknownConcept} »`);
    }
  }

  return Array.from(missing);
}

function buildCitations(
  matches: KnowledgeSearchMatch[],
  domains: DomainNode[],
): KnowledgeCitation[] {
  const maxScore = Math.max(...matches.map((m) => m.score), 1);
  return matches.map((m) => {
    const primarySource = m.item.sources[0];
    const sourceAttribution = formatSourceAttribution(m.item);
    return {
      id: m.item.id,
      code: m.item.code,
      title: m.item.title,
      domainId: m.item.domainId,
      domainName: getDomainName(domains, m.item.domainId),
      subdomainName: getSubdomainName(domains, m.item.subdomainId),
      chapter: m.item.chapter,
      sourceReference: primarySource?.reference ?? m.item.code,
      sourceTitle: primarySource?.title ?? m.item.title,
      version: m.item.version,
      status: m.item.status,
      lifecycleStatus: m.item.lifecycleStatus ?? (m.item.status === 'valide' ? 'published' : 'draft'),
      isTestData: m.item.isTestData,
      relevanceScore: Math.min(1, Number((m.score / maxScore).toFixed(2))),
      matchedReasons: m.matchedReasons,
      author: m.item.author,
      moderatorId: m.item.moderatorId,
      moderatorName: m.item.moderatorName,
      publishedAt: m.item.publishedAt,
      sourceDocumentId: m.item.sourceDocumentId,
      sourceDocumentName: m.item.sourceDocumentName,
      sourcePage: m.item.sourcePage,
      sourceAttribution,
    };
  });
}

function buildAdHocEntry(item: KnowledgeItem): IndexedKnowledgeEntry {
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

  const titleTokens = tokenize(item.title);
  const titleStems = new Set(titleTokens.map(lightStem));
  const chapterStems = new Set(tokenize(item.chapter).map(lightStem));
  const bodyStems = new Set(tokenize(body).map(lightStem));
  return {
    item,
    normalizedTitle: normalizeText(item.title),
    normalizedChapter: normalizeText(item.chapter),
    normalizedBody: normalizeText(body),
    normalizedFullText: normalizeText(`${item.title} ${item.chapter} ${body}`),
    titleTokens,
    titleStems,
    chapterStems,
    bodyStems,
    allStems: new Set([...titleStems, ...chapterStems, ...bodyStems]),
    indexedAt: item.indexedAt ?? new Date().toISOString(),
  };
}

export interface SearchEngineOptions {
  domains: DomainNode[];
  /** Raw items (used by isolated unit tests or fallback when indexedEntries is omitted) */
  items?: KnowledgeItem[];
  /** Pre-indexed entries directly from centralSearchIndex (single source of truth in runtime) */
  indexedEntries?: IndexedKnowledgeEntry[];
  vectorIndex?: VectorIndexAdapter;
  embeddingProvider?: EmbeddingProvider;
  minRelevanceScore?: number;
  maxResults?: number;
}

/**
 * Hybrid Pedagogical Knowledge Search Engine.
 * Strictly filters on `lifecycleStatus === 'published'` (or legacy `status === 'valide'`).
 */
export async function searchValidatedKnowledge(
  query: string,
  options: SearchEngineOptions,
): Promise<KnowledgeSearchResult> {
  const {
    domains,
    items,
    indexedEntries,
    vectorIndex,
    embeddingProvider,
    minRelevanceScore = 4.2,
    maxResults = 4,
  } = options;

  const queryNorm = normalizeText(query);
  const subjectNorm = extractDefinitionSubject(queryNorm);
  const queryTokens = Array.from(new Set(tokenize(query)));
  const queryStems = new Set(queryTokens.map(lightStem));

  const activeDomains = domains.filter((d) => d.active !== false);
  const activeDomainIds = new Set(activeDomains.map((d) => d.id));

  const publishedEntries: IndexedKnowledgeEntry[] = indexedEntries
    ? indexedEntries.filter((e) => isItemPublished(e.item) && activeDomainIds.has(e.item.domainId))
    : (items ?? [])
        .filter((item) => isItemPublished(item) && activeDomainIds.has(item.domainId))
        .map(buildAdHocEntry);

  const domainCheck = detectDomain(queryNorm, activeDomains, publishedEntries);
  const detectedDomainName = domainCheck.domainId
    ? getDomainName(activeDomains, domainCheck.domainId)
    : null;

  let searchMode: SearchMode = 'hybrid_lexical_graph';
  const vectorScores = new Map<string, number>();

  if (vectorIndex?.isConnected && embeddingProvider) {
    const queryVector = await embeddingProvider.embedText(query);
    if (queryVector) {
      searchMode = 'hybrid_vector_lexical';
      const hits = await vectorIndex.query(queryVector, 8);
      for (const hit of hits) {
        vectorScores.set(hit.id, hit.score);
      }
    }
  }

  if (isSimpleGreeting(queryNorm)) {
    return {
      query,
      questionCategory: 'in_domain',
      detectedDomainId: null,
      detectedDomainName: null,
      isOutOfDomain: false,
      isAmbiguous: false,
      coverage: 'absent',
      searchMode,
      matches: [],
      citations: [],
      missingAspects: [],
    };
  }

  const rawMatches: KnowledgeSearchMatch[] = [];
  for (const entry of publishedEntries) {
    const match = scoreEntry(
      entry,
      queryNorm,
      subjectNorm,
      queryTokens,
      queryStems,
      vectorScores.get(entry.item.id) ?? 0,
    );
    if (match) rawMatches.push(match);
  }

  rawMatches.sort((a, b) => b.score - a.score);
  const qualifying = rawMatches.filter((m) => m.score >= minRelevanceScore);

  // Category B: Explicitly out-of-domain only when NO active domain or published knowledge matched
  if (qualifying.length === 0 && domainCheck.isOutOfDomain) {
    return {
      query,
      questionCategory: 'out_of_domain',
      detectedDomainId: null,
      detectedDomainName: null,
      isOutOfDomain: true,
      isAmbiguous: false,
      coverage: 'out_of_domain',
      searchMode,
      matches: [],
      citations: [],
      missingAspects: [],
    };
  }

  if (qualifying.length === 0) {
    const meaningfulStems = queryTokens.map(lightStem);
    const hasAmbiguousTerm = meaningfulStems.some((t) => AMBIGUOUS_STANDALONE_TERMS.has(t));
    const isVeryShortVague = queryTokens.length <= 2 && domainCheck.totalDomainScore === 0;
    const isAmbiguous =
      (domainCheck.totalDomainScore === 0 && (hasAmbiguousTerm || isVeryShortVague || queryTokens.length > 0)) ||
      (domainCheck.totalDomainScore > 0 && queryTokens.length === 1 && hasAmbiguousTerm);

    if (domainCheck.totalDomainScore > 0 && !(queryTokens.length === 1 && hasAmbiguousTerm)) {
      return {
        query,
        questionCategory: 'in_domain',
        detectedDomainId: domainCheck.domainId,
        detectedDomainName,
        isOutOfDomain: false,
        isAmbiguous: false,
        coverage: 'absent',
        searchMode,
        matches: [],
        citations: [],
        missingAspects: [],
      };
    }

    if (isAmbiguous) {
      const domainLabelText = activeDomains.map((d) => `**${d.name}**`).join(', ') || '**Banque**, **Finance** ou **Assurance**';
      return {
        query,
        questionCategory: 'ambiguous',
        detectedDomainId: null,
        detectedDomainName: null,
        isOutOfDomain: false,
        isAmbiguous: true,
        coverage: 'ambiguous',
        searchMode,
        matches: [],
        citations: [],
        missingAspects: [],
        clarificationMessage: `Ta question est un peu trop générale pour que je la classe avec certitude. Peux-tu préciser le domaine concerné (${domainLabelText}) ainsi que la notion exacte que tu souhaites étudier ?`,
      };
    }

    return {
      query,
      questionCategory: 'in_domain',
      detectedDomainId: domainCheck.domainId,
      detectedDomainName,
      isOutOfDomain: false,
      isAmbiguous: false,
      coverage: 'absent',
      searchMode,
      matches: [],
      citations: [],
      missingAspects: [],
    };
  }

  const wantsMultiConcept =
    /\b(difference|comparer|comparaison|lien|relation|entre|et)\b/.test(queryNorm);

  const selected = new Map<string, KnowledgeSearchMatch>();
  for (const m of qualifying.slice(0, maxResults)) {
    selected.set(m.item.id, m);
  }

  if (wantsMultiConcept) {
    const publishedById = new Map(publishedEntries.map((e) => [e.item.id, e.item]));
    for (const baseMatch of qualifying.slice(0, 2)) {
      for (const relId of baseMatch.item.relatedKnowledgeIds ?? []) {
        if (selected.has(relId) || selected.size >= maxResults) continue;
        const relatedItem = publishedById.get(relId);
        if (!relatedItem) continue;
        const relatedTitleNorm = normalizeText(relatedItem.title);
        const relatedTermsHit =
          (relatedItem.synonyms ?? []).some((syn) => {
            const ns = normalizeText(syn);
            return ns.length <= 3
              ? new RegExp(`\\b${ns}\\b`).test(queryNorm)
              : queryNorm.includes(ns);
          }) || queryNorm.includes(relatedTitleNorm);

        if (relatedTermsHit) {
          selected.set(relId, {
            item: relatedItem,
            score: Number((baseMatch.score * 0.78).toFixed(2)),
            lexicalScore: 0,
            synonymScore: 0,
            phraseScore: 0,
            vectorScore: 0,
            relationExpanded: true,
            matchedTerms: [],
            matchedReasons: [`Notion liée à « ${baseMatch.item.title} »`],
          });
        }
      }
    }
  }

  const finalMatches = Array.from(selected.values()).sort((a, b) => b.score - a.score);
  const missingAspects = detectMissingAspects(queryNorm, finalMatches);
  const coverage: CoverageStatus = missingAspects.length > 0 ? 'partial' : 'complete';

  const resolvedDomainId =
    domainCheck.domainId ?? finalMatches[0]?.item.domainId ?? null;
  const resolvedDomainName = resolvedDomainId
    ? getDomainName(domains, resolvedDomainId)
    : null;

  return {
    query,
    questionCategory: 'in_domain',
    detectedDomainId: resolvedDomainId,
    detectedDomainName: resolvedDomainName,
    isOutOfDomain: false,
    isAmbiguous: false,
    coverage,
    searchMode,
    matches: finalMatches,
    citations: buildCitations(finalMatches, domains),
    missingAspects,
  };
}
