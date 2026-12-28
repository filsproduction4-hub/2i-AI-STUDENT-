import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Info,
  Search,
} from 'lucide-react';
import { subscribeCatalogUpdated } from '../services/domainSync';
import { knowledgeClient } from '../services/knowledgeClient';
import type {
  KnowledgeDomainSummary,
  KnowledgeItemDetail,
  KnowledgeItemSummary,
  KnowledgeSystemStatus,
} from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface KnowledgeLibraryViewProps {
  initialItemId?: string | null;
  onClearInitialItem?: () => void;
  onBackToChat: () => void;
  onAskAboutTopic: (prompt: string) => void;
}

const STATUS_LABELS: Record<string, string> = {
  valide: 'Validé',
  en_attente: 'En attente de validation',
  brouillon: 'Brouillon',
  archive: 'Archivé',
};

const TYPE_LABELS: Record<string, string> = {
  concept: 'Concept',
  formule: 'Formule',
  methode: 'Méthode',
  reglementation: 'Réglementation',
  cas_pratique: 'Cas pratique',
};

export function KnowledgeLibraryView({
  initialItemId,
  onClearInitialItem,
  onBackToChat,
  onAskAboutTopic,
}: KnowledgeLibraryViewProps) {
  const [status, setStatus] = useState<KnowledgeSystemStatus | null>(null);
  const [domains, setDomains] = useState<KnowledgeDomainSummary[]>([]);
  const [items, setItems] = useState<KnowledgeItemSummary[]>([]);
  const [selectedDomainId, setSelectedDomainId] = useState<string>('all');
  const [selectedSubdomainId, setSelectedSubdomainId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatchedIds, setSearchMatchedIds] = useState<string[] | null>(null);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeDetail, setActiveDetail] = useState<KnowledgeItemDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [openSolutions, setOpenSolutions] = useState<Record<string, boolean>>({});

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sysStatus, domainList, itemList] = await Promise.all([
        knowledgeClient.fetchStatus(),
        knowledgeClient.fetchDomains(),
        knowledgeClient.fetchItems(),
      ]);
      setStatus(sysStatus);
      setDomains(domainList);
      setItems(itemList);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger la bibliothèque de connaissances.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLibrary();
    return subscribeCatalogUpdated(() => {
      void loadLibrary();
    });
  }, [loadLibrary]);

  useEffect(() => {
    if (
      selectedDomainId !== 'all' &&
      domains.length > 0 &&
      !domains.some((d) => d.id === selectedDomainId)
    ) {
      setSelectedDomainId('all');
      setSelectedSubdomainId('all');
    }
  }, [domains, selectedDomainId]);

  const openDetail = async (itemId: string) => {
    setDetailLoading(true);
    setError(null);
    setOpenSolutions({});
    try {
      const detail = await knowledgeClient.fetchItemDetail(itemId);
      setActiveDetail(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fiche introuvable.');
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    if (!initialItemId) return;
    void openDetail(initialItemId);
    onClearInitialItem?.();
  }, [initialItemId, onClearInitialItem]);

  // Run backend knowledge search when user submits or clears search
  const handleRunSearch = async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchMatchedIds(null);
      setSearchNotice(null);
      return;
    }
    setSearchNotice(null);
    try {
      const res = await knowledgeClient.search(trimmed);
      const ids = res.citations.map((c) => c.id);
      setSearchMatchedIds(ids);
      if (res.coverage === 'out_of_domain') {
        setSearchNotice('Requête identifiée hors du périmètre des domaines actifs.');
      } else if (res.coverage === 'absent') {
        setSearchNotice('Aucune connaissance validée trouvée pour cette formulation.');
      } else if (res.coverage === 'partial') {
        setSearchNotice(
          `Couverture partielle : ${res.missingAspects.join(', ')} non documenté(s).`,
        );
      } else {
        setSearchNotice(
          `${ids.length} ${ids.length > 1 ? 'fiches pertinentes trouvées' : 'fiche pertinente trouvée'}${
            res.detectedDomainName ? ` · Domaine : ${res.detectedDomainName}` : ''
          }`,
        );
      }
    } catch {
      setSearchNotice('Erreur lors de la recherche dans la bibliothèque.');
    }
  };

  const activeDomain = useMemo(
    () => domains.find((d) => d.id === selectedDomainId) ?? null,
    [domains, selectedDomainId],
  );

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      if (selectedDomainId !== 'all' && item.domainId !== selectedDomainId) return false;
      if (selectedSubdomainId !== 'all' && item.subdomainId !== selectedSubdomainId) return false;
      if (searchMatchedIds !== null && !searchMatchedIds.includes(item.id)) return false;
      return true;
    });
  }, [items, selectedDomainId, selectedSubdomainId, searchMatchedIds]);

  const handleSelectDomain = (domainId: string) => {
    setSelectedDomainId(domainId);
    setSelectedSubdomainId('all');
  };

  // Detail view of a single knowledge record
  if (activeDetail) {
    return (
      <div className="scrollbar-navy flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-10">
        <div className="animate-fade-rise mx-auto max-w-3xl">
          <button
            type="button"
            onClick={() => setActiveDetail(null)}
            className="mb-5 inline-flex min-h-[40px] items-center gap-2 rounded-lg px-2 text-sm text-[#9FB3D1] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Retour à la bibliothèque</span>
          </button>

          {activeDetail.isTestData && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#FFD700]/30 bg-[#0B2348]/85 px-4 py-3 text-xs leading-relaxed text-[#E2EAF6]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#FFD700]" aria-hidden="true" />
              <span>
                <strong className="font-semibold text-[#FFD700]">
                  Donnée de test fictive :
                </strong>{' '}
                cette fiche sert à tester le cerveau pédagogique et n’est pas un cours officiel
                validé par un enseignant.
              </span>
            </div>
          )}

          {/* Header metadata */}
          <div className="border-b border-white/[0.1] pb-5">
            <p className="text-xs text-[#9FB3D1]">
              <span className="text-[#FFD700]">{activeDetail.domainName}</span>
              <span aria-hidden="true"> · </span>
              <span>{activeDetail.subdomainName}</span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono text-[#C3D1E6]">{activeDetail.code}</span>
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {activeDetail.title}
            </h1>
            <p className="mt-2 text-xs text-[#9FB3D1]">
              <span>{activeDetail.chapter}</span>
              <span aria-hidden="true"> · </span>
              <span>{TYPE_LABELS[activeDetail.type] ?? activeDetail.type}</span>
              <span aria-hidden="true"> · </span>
              <span>Version {activeDetail.version}</span>
              <span aria-hidden="true"> · </span>
              <span>{STATUS_LABELS[activeDetail.status] ?? activeDetail.status}</span>
            </p>
          </div>

          <div className="mt-6 space-y-7 text-[15px] leading-relaxed text-[#EDF2FA]">
            <section>
              <h2 className="mb-2 text-base font-semibold text-[#FFD700]">Définition</h2>
              <p>{activeDetail.definition}</p>
            </section>

            <section>
              <h2 className="mb-2 text-base font-semibold text-[#FFD700]">
                Explication détaillée
              </h2>
              <p className="text-[#DCE6F5]">{activeDetail.detailedExplanation}</p>
            </section>

            {activeDetail.formulas.length > 0 && (
              <section>
                <h2 className="mb-2.5 text-base font-semibold text-[#FFD700]">
                  Formules mathématiques
                </h2>
                <div className="space-y-3">
                  {activeDetail.formulas.map((f) => (
                    <div
                      key={f.label}
                      className="rounded-xl border border-white/[0.1] bg-[#0B2348]/55 p-4"
                    >
                      <p className="text-sm font-medium text-white">{f.label}</p>
                      <div className="mt-1">
                        <MarkdownRenderer content={`$$${f.latex}$$`} />
                      </div>
                      {f.notes && (
                        <p className="mt-1 text-xs text-[#9FB3D1]">{f.notes}</p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {activeDetail.variables.length > 0 && (
              <section>
                <h2 className="mb-2.5 text-base font-semibold text-[#FFD700]">
                  Explication des variables
                </h2>
                <div className="scrollbar-navy overflow-x-auto rounded-xl border border-white/[0.1] bg-[#0B2348]/50">
                  <table className="w-full min-w-[340px] border-collapse text-left text-sm">
                    <thead className="border-b border-[#FFD700]/25 bg-[#0B2348] text-xs text-[#FFD700]">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Symbole</th>
                        <th className="px-4 py-2.5 font-semibold">Signification</th>
                        <th className="px-4 py-2.5 font-semibold">Unité</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.07]">
                      {activeDetail.variables.map((v) => (
                        <tr key={v.symbol}>
                          <td className="px-4 py-2.5 font-mono text-white">{v.symbol}</td>
                          <td className="px-4 py-2.5 text-[#DCE6F5]">{v.meaning}</td>
                          <td className="px-4 py-2.5 text-[#9FB3D1]">{v.unit ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {activeDetail.practicalExamples.length > 0 && (
              <section>
                <h2 className="mb-2.5 text-base font-semibold text-[#FFD700]">
                  Exemples pratiques
                </h2>
                <div className="space-y-3">
                  {activeDetail.practicalExamples.map((ex) => (
                    <div
                      key={ex.title}
                      className="rounded-xl border border-white/[0.1] bg-[#0B2348]/60 p-4"
                    >
                      <h3 className="text-sm font-semibold text-white">{ex.title}</h3>
                      <p className="mt-1.5 text-sm text-[#C3D1E6]">{ex.scenario}</p>
                      <p className="mt-2.5 border-t border-white/[0.08] pt-2.5 text-sm text-[#EDF2FA]">
                        {ex.solution}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {activeDetail.applications.length > 0 && (
              <section>
                <h2 className="mb-2 text-base font-semibold text-[#FFD700]">Applications</h2>
                <ul className="list-disc space-y-1.5 pl-5 text-sm text-[#DCE6F5] marker:text-[#FFD700]">
                  {activeDetail.applications.map((app) => (
                    <li key={app}>{app}</li>
                  ))}
                </ul>
              </section>
            )}

            {activeDetail.exercises.length > 0 && (
              <section>
                <h2 className="mb-2.5 text-base font-semibold text-[#FFD700]">
                  Exercices et corrections
                </h2>
                <div className="space-y-3">
                  {activeDetail.exercises.map((ex) => {
                    const isOpen = Boolean(openSolutions[ex.id]);
                    return (
                      <div
                        key={ex.id}
                        className="rounded-xl border border-white/[0.1] bg-[#0B2348]/60 p-4"
                      >
                        <p className="text-sm text-white">{ex.statement}</p>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenSolutions((prev) => ({ ...prev, [ex.id]: !prev[ex.id] }))
                          }
                          aria-expanded={isOpen}
                          className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.12] px-3 py-1.5 text-xs font-medium text-[#FFD700] transition-colors hover:bg-[#061735]"
                        >
                          <span>{isOpen ? 'Masquer la correction' : 'Voir la correction'}</span>
                          {isOpen ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        {isOpen && (
                          <p className="mt-3 border-t border-white/[0.08] pt-3 text-sm text-[#DCE6F5]">
                            {ex.solution}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {activeDetail.sources.length > 0 && (
              <section className="border-t border-white/[0.1] pt-5">
                <h2 className="mb-2 text-sm font-semibold text-white">Sources et métadonnées</h2>
                <ul className="space-y-1.5 text-xs text-[#9FB3D1]">
                  {activeDetail.sources.map((src) => (
                    <li key={src.id}>
                      <span className="text-[#E2EAF6]">{src.title}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono text-[#FFD700]">{src.reference}</span>
                    </li>
                  ))}
                  <li className="pt-1">
                    <span>Auteur : {activeDetail.author}</span>
                    <span aria-hidden="true"> · </span>
                    <span>
                      Mise à jour : {new Date(activeDetail.updatedAt).toLocaleDateString('fr-FR')}
                    </span>
                  </li>
                </ul>
              </section>
            )}
          </div>

          <div className="mt-8 flex flex-col gap-3 border-t border-white/[0.1] pt-6 sm:flex-row">
            <button
              type="button"
              onClick={() =>
                onAskAboutTopic(
                  `Explique-moi de façon pédagogique la notion « ${activeDetail.title} » avec un exemple chiffré et un tableau récapitulatif.`,
                )
              }
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#FFD700] px-5 py-2.5 text-sm font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <span>Approfondir dans le chat</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="scrollbar-navy flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-10">
      <div className="animate-fade-rise mx-auto max-w-4xl">
        <button
          type="button"
          onClick={onBackToChat}
          className="mb-5 inline-flex min-h-[40px] items-center gap-2 rounded-lg px-2 text-sm text-[#9FB3D1] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Retour à la conversation</span>
        </button>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Bibliothèque de cours
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[#9FB3D1]">
              Connaissances validées disponibles pour répondre en{' '}
              {domains.length > 0
                ? domains.map((d) => d.name).join(', ')
                : 'Banque, Finance et Assurance'}
              .
            </p>
          </div>

          {status && (
            <p className="text-xs text-[#9FB3D1] tabular-nums">
              {status.countsByStatus.valide} validées · {status.countsByStatus.brouillon}{' '}
              brouillon · {status.countsByStatus.en_attente} en attente
            </p>
          )}
        </div>

        {/* Honest provisional storage & test data disclosure */}
        {status && (
          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#FFD700]/25 bg-[#0B2348]/75 px-4 py-3 text-xs leading-relaxed text-[#DCE6F5]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#FFD700]" aria-hidden="true" />
            <div>
              <span className="font-semibold text-[#FFD700]">Mode test provisoire :</span>{' '}
              {status.notice} Les fiches visibles ci-dessous sont explicitement marquées{' '}
              <span className="text-white">données de test fictives</span> (le panneau
              enseignant sera développé à l’étape 3).
            </div>
          </div>
        )}

        {/* Search bar connected to backend Pedagogical Brain search engine */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleRunSearch();
          }}
          className="mt-5 flex gap-2"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9FB3D1]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                const next = e.target.value;
                setSearchQuery(next);
                if (!next.trim()) {
                  setSearchMatchedIds(null);
                  setSearchNotice(null);
                }
              }}
              placeholder="Rechercher une notion, un synonyme ou une formule (ex. NPV, cotisation, prêt)…"
              aria-label="Rechercher dans la bibliothèque de connaissances"
              className="h-11 w-full rounded-xl border border-white/[0.12] bg-[#0B2348] pr-4 pl-10 text-sm text-white placeholder:text-[#9FB3D1]/70 focus:border-[#FFD700]/60 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="h-11 shrink-0 rounded-xl bg-[#FFD700] px-4 text-sm font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            Rechercher
          </button>
        </form>

        {searchNotice && (
          <p className="mt-2.5 text-xs text-[#C3D1E6]">{searchNotice}</p>
        )}

        {/* Domain tabs */}
        <div
          role="tablist"
          aria-label="Filtrer par domaine"
          className="mt-6 flex flex-wrap gap-1.5 rounded-xl bg-[#0B2348]/80 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedDomainId === 'all'}
            onClick={() => handleSelectDomain('all')}
            className={`min-h-[40px] flex-1 rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-colors sm:text-sm ${
              selectedDomainId === 'all'
                ? 'bg-[#FFD700] font-semibold text-[#061735]'
                : 'text-[#C3D1E6] hover:text-white'
            }`}
          >
            Tout ({items.length})
          </button>
          {domains.map((domain) => (
            <button
              key={domain.id}
              type="button"
              role="tab"
              aria-selected={selectedDomainId === domain.id}
              onClick={() => handleSelectDomain(domain.id)}
              className={`min-h-[40px] flex-1 rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-colors sm:text-sm ${
                selectedDomainId === domain.id
                  ? 'bg-[#FFD700] font-semibold text-[#061735]'
                  : 'text-[#C3D1E6] hover:text-white'
              }`}
            >
              {domain.name} ({domain.validatedCount})
            </button>
          ))}
        </div>

        {/* Subdomains list for active domain */}
        {activeDomain && (
          <div className="mt-4">
            <div className="scrollbar-navy flex gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedSubdomainId('all')}
                className={`min-h-[36px] shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  selectedSubdomainId === 'all'
                    ? 'border-[#FFD700]/60 bg-[#0B2348] text-[#FFD700]'
                    : 'border-white/[0.08] text-[#9FB3D1] hover:text-white'
                }`}
              >
                Tous les sous-domaines
              </button>
              {activeDomain.subdomains.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSelectedSubdomainId(sub.id)}
                  className={`min-h-[36px] shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    selectedSubdomainId === sub.id
                      ? 'border-[#FFD700]/60 bg-[#0B2348] text-[#FFD700]'
                      : 'border-white/[0.08] text-[#9FB3D1] hover:text-white'
                  }`}
                >
                  {sub.name}
                  {sub.validatedCount > 0 ? ` (${sub.validatedCount})` : ''}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Loading / Error states */}
        {loading && (
          <div className="mt-10 py-10 text-center text-sm text-[#9FB3D1]">
            Chargement de la bibliothèque…
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-6 flex items-center gap-2.5 rounded-xl border border-red-400/30 bg-red-950/35 px-4 py-3 text-sm text-red-100"
          >
            <AlertCircle className="h-4.5 w-4.5 shrink-0 text-red-300" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {detailLoading && (
          <div className="mt-6 text-center text-xs text-[#9FB3D1]">
            Ouverture de la fiche…
          </div>
        )}

        {/* Knowledge items grid */}
        {!loading && !error && (
          <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {visibleItems.length === 0 ? (
              <div className="col-span-full rounded-2xl border border-white/[0.08] bg-[#0B2348]/45 px-5 py-10 text-center">
                <BookOpen
                  className="mx-auto h-7 w-7 text-[#9FB3D1]/60"
                  aria-hidden="true"
                />
                <p className="mt-3 text-sm font-medium text-white">
                  Aucune fiche validée dans cette sélection
                </p>
                <p className="mt-1 text-xs text-[#9FB3D1]">
                  Les sous-domaines vides seront alimentés lors de la prochaine étape.
                </p>
              </div>
            ) : (
              visibleItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void openDetail(item.id)}
                  className="group flex flex-col justify-between rounded-2xl border border-white/[0.09] bg-[#0B2348]/70 p-4.5 text-left transition-all duration-150 hover:border-[#FFD700]/45 hover:bg-[#0B2348] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
                >
                  <div>
                    <p className="text-[11px] text-[#9FB3D1]">
                      <span className="font-medium text-[#FFD700]">{item.domainName}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{item.subdomainName}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono">{item.code}</span>
                    </p>
                    <h2 className="mt-2 text-base font-semibold leading-snug text-white group-hover:text-[#FFD700]">
                      {item.title}
                    </h2>
                    <p className="mt-1 text-xs text-[#9FB3D1]">{item.chapter}</p>
                    <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[#C3D1E6]">
                      {item.definition}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-white/[0.07] pt-3 text-[11px] text-[#9FB3D1]">
                    <span>
                      {item.isTestData ? (
                        <span className="text-[#FFD700]/90">Donnée de test fictive</span>
                      ) : (
                        <span>Validé</span>
                      )}
                      <span aria-hidden="true"> · </span>
                      <span>v{item.version}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-white group-hover:text-[#FFD700]">
                      <span>Consulter</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
