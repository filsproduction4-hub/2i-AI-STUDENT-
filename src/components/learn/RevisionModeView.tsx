import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  HelpCircle,
  Send,
  Sparkles,
} from 'lucide-react';
import { learningClient } from '../../services/learningClient';
import type {
  LearningCatalogResponse,
  LearningSourceDetail,
  TeacherUser,
} from '../../types';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { SourceCitationCard } from './SourceCitationCard';

interface RevisionModeViewProps {
  catalog: LearningCatalogResponse;
  currentUser: TeacherUser | null;
  initialKnowledgeId?: string | null;
  onClearInitialKnowledge?: () => void;
  onRequireAuth: () => void;
  onStatsUpdated: () => void;
}

export function RevisionModeView({
  catalog,
  currentUser,
  initialKnowledgeId,
  onClearInitialKnowledge,
  onRequireAuth,
  onStatsUpdated,
}: RevisionModeViewProps) {
  const domains = catalog.domains;

  const [selectedDomainId, setSelectedDomainId] = useState<string>(
    () => domains[0]?.id ?? '',
  );
  const [selectedChapter, setSelectedChapter] = useState<string>(
    () => domains[0]?.chapters[0]?.chapter ?? '',
  );
  const [selectedItemId, setSelectedItemId] = useState<string>(
    () => domains[0]?.chapters[0]?.items[0]?.id ?? '',
  );

  const [revisedIds, setRevisedIds] = useState<Record<string, boolean>>({});
  const [recording, setRecording] = useState(false);
  const [recordFeedback, setRecordFeedback] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);
  const [qaResult, setQaResult] = useState<{
    question: string;
    answer: string;
    grounded: boolean;
    sources: LearningSourceDetail[];
  } | null>(null);

  // Jump directly to a specific notion when requested (e.g. from "Notion à revoir")
  useEffect(() => {
    if (!initialKnowledgeId) return;
    for (const domain of domains) {
      for (const ch of domain.chapters) {
        const match = ch.items.find((item) => item.id === initialKnowledgeId);
        if (match) {
          setSelectedDomainId(domain.id);
          setSelectedChapter(ch.chapter);
          setSelectedItemId(match.id);
          setQaResult(null);
          setRecordFeedback(null);
          onClearInitialKnowledge?.();
          return;
        }
      }
    }
    onClearInitialKnowledge?.();
  }, [initialKnowledgeId, domains, onClearInitialKnowledge]);

  // Keep domain, chapter and notion selections valid whenever catalog updates dynamically
  useEffect(() => {
    if (domains.length === 0) {
      setSelectedDomainId('');
      setSelectedChapter('');
      setSelectedItemId('');
      return;
    }
    const validDomain = domains.find((d) => d.id === selectedDomainId) ?? domains[0];
    if (validDomain.id !== selectedDomainId) {
      setSelectedDomainId(validDomain.id);
    }
    const validChapter =
      validDomain.chapters.find((c) => c.chapter === selectedChapter) ??
      validDomain.chapters[0] ??
      null;
    const nextChapterName = validChapter?.chapter ?? '';
    if (nextChapterName !== selectedChapter) {
      setSelectedChapter(nextChapterName);
    }
    const nextItems = validChapter?.items ?? [];
    const validItem = nextItems.find((i) => i.id === selectedItemId) ?? nextItems[0] ?? null;
    const nextItemId = validItem?.id ?? '';
    if (nextItemId !== selectedItemId) {
      setSelectedItemId(nextItemId);
    }
  }, [domains, selectedDomainId, selectedChapter, selectedItemId]);

  const activeDomain = useMemo(
    () => domains.find((d) => d.id === selectedDomainId) ?? domains[0] ?? null,
    [domains, selectedDomainId],
  );

  const activeChapters = activeDomain?.chapters ?? [];

  const activeChapterObj = useMemo(
    () =>
      activeChapters.find((c) => c.chapter === selectedChapter) ?? activeChapters[0] ?? null,
    [activeChapters, selectedChapter],
  );

  const activeItems = activeChapterObj?.items ?? [];

  const activeItem = useMemo(
    () => activeItems.find((i) => i.id === selectedItemId) ?? activeItems[0] ?? null,
    [activeItems, selectedItemId],
  );

  const handleDomainChange = (domainId: string) => {
    setSelectedDomainId(domainId);
    const dom = domains.find((d) => d.id === domainId);
    const firstCh = dom?.chapters[0];
    setSelectedChapter(firstCh?.chapter ?? '');
    setSelectedItemId(firstCh?.items[0]?.id ?? '');
    setQaResult(null);
    setQaError(null);
    setRecordFeedback(null);
  };

  const handleChapterChange = (chapter: string) => {
    setSelectedChapter(chapter);
    const ch = activeChapters.find((c) => c.chapter === chapter);
    setSelectedItemId(ch?.items[0]?.id ?? '');
    setQaResult(null);
    setQaError(null);
    setRecordFeedback(null);
  };

  const handleItemChange = (itemId: string) => {
    setSelectedItemId(itemId);
    setQaResult(null);
    setQaError(null);
    setRecordFeedback(null);
  };

  const handleMarkRevised = async () => {
    if (!activeItem) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setRecording(true);
    setRecordFeedback(null);
    try {
      await learningClient.recordRevision(activeItem.id);
      setRevisedIds((prev) => ({ ...prev, [activeItem.id]: true }));
      setRecordFeedback('Révision enregistrée dans tes résultats et ton historique.');
      onStatsUpdated();
    } catch (err) {
      setRecordFeedback(
        err instanceof Error ? err.message : "Impossible d'enregistrer la révision.",
      );
    } finally {
      setRecording(false);
    }
  };

  const handleAskQuestion = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeItem || !question.trim()) return;
    setAsking(true);
    setQaError(null);
    try {
      const res = await learningClient.askRevisionQuestion(activeItem.id, question.trim());
      setQaResult({
        question: question.trim(),
        answer: res.answer,
        grounded: res.grounded,
        sources: res.sources,
      });
      setQuestion('');
    } catch (err) {
      setQaError(
        err instanceof Error ? err.message : 'Erreur lors de la réponse complémentaire.',
      );
    } finally {
      setAsking(false);
    }
  };

  if (domains.length === 0) {
    return (
      <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348]/70 p-6 text-center">
        <BookOpen className="mx-auto mb-3 h-8 w-8 text-[#FFD700]" aria-hidden="true" />
        <h2 className="text-base font-semibold text-white">
          Aucun domaine actif disponible pour la révision
        </h2>
        <p className="mt-1.5 text-xs text-[#9FB3D1]">
          Les connaissances en brouillon ou en attente de validation ne sont pas affichées dans l&apos;espace étudiant.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Selection bar */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/75 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="rev-domain"
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[#9FB3D1]"
            >
              1. Domaine d&apos;étude
            </label>
            <select
              id="rev-domain"
              value={activeDomain?.id ?? ''}
              onChange={(e) => handleDomainChange(e.target.value)}
              className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#061735] px-3 text-xs font-medium text-white focus:border-[#FFD700]/60 focus:outline-none"
            >
              {domains.map((dom) => (
                <option key={dom.id} value={dom.id}>
                  {dom.name} ({dom.publishedCount})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="rev-chapter"
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[#9FB3D1]"
            >
              2. Chapitre
            </label>
            <select
              id="rev-chapter"
              value={activeChapterObj?.chapter ?? ''}
              disabled={activeChapters.length === 0}
              onChange={(e) => handleChapterChange(e.target.value)}
              className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#061735] px-3 text-xs font-medium text-white focus:border-[#FFD700]/60 focus:outline-none disabled:opacity-60"
            >
              {activeChapters.length === 0 ? (
                <option value="">Aucun chapitre disponible</option>
              ) : (
                activeChapters.map((ch) => (
                  <option key={ch.chapter} value={ch.chapter}>
                    {ch.chapter} ({ch.itemsCount})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label
              htmlFor="rev-notion"
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[#9FB3D1]"
            >
              3. Notion publiée
            </label>
            <select
              id="rev-notion"
              value={activeItem?.id ?? ''}
              disabled={activeItems.length === 0}
              onChange={(e) => handleItemChange(e.target.value)}
              className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#061735] px-3 text-xs font-medium text-white focus:border-[#FFD700]/60 focus:outline-none disabled:opacity-60"
            >
              {activeItems.length === 0 ? (
                <option value="">Aucune notion publiée</option>
              ) : (
                activeItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      </section>

      {!activeItem && activeDomain && (
        <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348]/70 p-6 text-center">
          <BookOpen className="mx-auto mb-2.5 h-7 w-7 text-[#FFD700]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">
            {activeChapters.length === 0
              ? `Aucun chapitre enregistré dans « ${activeDomain.name} » pour le moment`
              : `Aucune connaissance publiée dans le chapitre « ${activeChapterObj?.chapter ?? ''} »`}
          </h2>
          <p className="mt-1 text-xs text-[#9FB3D1]">
            Les fiches en brouillon, en attente de validation ou archivées restent masquées jusqu&apos;à leur publication par l&apos;administrateur.
          </p>
        </div>
      )}

      {/* Published Notion Sheet */}
      {activeItem && (
        <article className="space-y-5 rounded-2xl border border-white/[0.1] bg-[#0B2348]/85 p-5">
          <header className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium text-[#FFD700]">
                {activeDomain?.name} · {activeChapterObj?.chapter} · {activeItem.code}
              </div>
              <h2 className="mt-1 text-lg font-bold text-white sm:text-xl">
                {activeItem.title}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => void handleMarkRevised()}
              disabled={recording}
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                revisedIds[activeItem.id]
                  ? 'border border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                  : 'bg-[#FFD700] text-[#061735] hover:bg-[#FFE44D]'
              } disabled:opacity-60`}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>
                {recording
                  ? 'Enregistrement...'
                  : revisedIds[activeItem.id]
                    ? 'Notion révisée'
                    : 'Marquer comme révisée'}
              </span>
            </button>
          </header>

          {recordFeedback && (
            <p className="text-xs font-medium text-emerald-300">{recordFeedback}</p>
          )}

          {/* Definition */}
          <section>
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#FFD700]">
              Définition officielle du cours
            </h3>
            <div className="rounded-xl border border-white/[0.08] bg-[#061735]/70 p-4 text-sm">
              <MarkdownRenderer content={activeItem.definition} />
            </div>
          </section>

          {/* Detailed Explanation */}
          {activeItem.detailedExplanation && (
            <section>
              <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#FFD700]">
                Explication détaillée
              </h3>
              <div className="text-sm">
                <MarkdownRenderer content={activeItem.detailedExplanation} />
              </div>
            </section>
          )}

          {/* Formulas & Variables */}
          {activeItem.formulas.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#FFD700]">
                Formules à retenir
              </h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {activeItem.formulas.map((f, idx) => (
                  <div
                    key={`${f.label}-${idx}`}
                    className="rounded-xl border border-[#FFD700]/20 bg-[#061735]/80 p-3.5"
                  >
                    <div className="mb-1.5 text-xs font-semibold text-white">{f.label}</div>
                    <div className="text-sm">
                      <MarkdownRenderer
                        content={f.latex.includes('$') ? f.latex : `$$${f.latex}$$`}
                      />
                    </div>
                    {f.notes && <p className="mt-1.5 text-xs text-[#9FB3D1]">{f.notes}</p>}
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeItem.variables.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#FFD700]">
                Variables et notations
              </h3>
              <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#061735]/70">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/[0.08] text-[#9FB3D1]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Symbole</th>
                      <th className="px-3 py-2 font-semibold">Signification</th>
                      <th className="px-3 py-2 font-semibold">Unité</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {activeItem.variables.map((v, idx) => (
                      <tr key={`${v.symbol}-${idx}`}>
                        <td className="px-3 py-2 font-mono font-semibold text-[#FFD700]">
                          {v.symbol}
                        </td>
                        <td className="px-3 py-2 text-[#EDF2FA]">{v.meaning}</td>
                        <td className="px-3 py-2 text-[#9FB3D1]">{v.unit || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Practical Examples */}
          {activeItem.practicalExamples.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#FFD700]">
                Exemples pratiques
              </h3>
              <div className="space-y-3">
                {activeItem.practicalExamples.map((ex, idx) => (
                  <div
                    key={`${ex.title}-${idx}`}
                    className="rounded-xl border border-white/[0.08] bg-[#061735]/70 p-4 text-xs sm:text-sm"
                  >
                    <div className="font-semibold text-white">{ex.title}</div>
                    <div className="mt-1.5 text-[#E2EAF6]">
                      <MarkdownRenderer content={ex.scenario} />
                    </div>
                    {ex.solution && (
                      <div className="mt-2.5 border-t border-white/[0.08] pt-2.5 text-[#C3D1E6]">
                        <div className="mb-1 text-[11px] font-semibold uppercase text-[#FFD700]">
                          Résolution
                        </div>
                        <MarkdownRenderer content={ex.solution} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Applications */}
          {activeItem.applications.length > 0 && (
            <section>
              <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#FFD700]">
                Applications professionnelles
              </h3>
              <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-[#EDF2FA] marker:text-[#FFD700] sm:text-sm">
                {activeItem.applications.map((appText, idx) => (
                  <li key={idx}>{appText}</li>
                ))}
              </ul>
            </section>
          )}

          {/* Verified Source */}
          <section className="space-y-2 border-t border-white/[0.08] pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#9FB3D1]">
              Source pédagogique vérifiée
            </h3>
            <SourceCitationCard source={activeItem.source} />
          </section>
        </article>
      )}

      {/* Complementary Question Box */}
      {activeItem && (
        <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348]/80 p-5">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-white">
            <HelpCircle className="h-4 w-4 text-[#FFD700]" aria-hidden="true" />
            <span>Poser une question complémentaire sur « {activeItem.title} »</span>
          </div>
          <p className="mb-3 text-xs text-[#9FB3D1]">
            L&apos;assistant répond uniquement à partir des connaissances validées et publiées du cours. Si une précision manque dans le cours, cela te sera indiqué honnêtement.
          </p>

          <form onSubmit={(e) => void handleAskQuestion(e)} className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={`Ex: Peux-tu préciser un point sur ${activeItem.title} ?`}
              aria-label="Question complémentaire sur la notion"
              className="h-11 min-w-0 flex-1 rounded-xl border border-white/[0.12] bg-[#061735] px-3.5 text-xs text-white placeholder:text-[#9FB3D1]/70 focus:border-[#FFD700]/60 focus:outline-none sm:text-sm"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#FFD700] px-4 text-xs font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{asking ? 'Analyse...' : 'Demander'}</span>
            </button>
          </form>

          {qaError && (
            <div className="mt-3 flex items-center gap-2 text-xs text-red-300" role="alert">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{qaError}</span>
            </div>
          )}

          {qaResult && (
            <div className="mt-4 space-y-3 rounded-xl border border-white/[0.1] bg-[#061735]/80 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#FFD700]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Question : {qaResult.question}</span>
              </div>
              {!qaResult.grounded && (
                <p className="text-xs font-medium text-amber-300">
                  Information non couverte dans les cours publiés actuels — aucune donnée n&apos;a été inventée.
                </p>
              )}
              <div className="text-sm">
                <MarkdownRenderer content={qaResult.answer} />
              </div>
              {qaResult.sources.length > 0 && (
                <div className="space-y-2 pt-2">
                  {qaResult.sources.map((src) => (
                    <SourceCitationCard key={src.knowledgeId} source={src} />
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
