import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  PenTool,
  RefreshCw,
  Send,
  XCircle,
} from 'lucide-react';
import { learningClient } from '../../services/learningClient';
import type {
  AnswerVerdict,
  LearningCatalogResponse,
  LearningExerciseType,
  LearningQuestion,
  StudentExerciseAttempt,
  TeacherUser,
} from '../../types';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { SourceCitationCard } from './SourceCitationCard';

interface ExercisesModeViewProps {
  catalog: LearningCatalogResponse;
  currentUser: TeacherUser | null;
  onRequireAuth: () => void;
  onJumpToRevision: (knowledgeId: string) => void;
  onStatsUpdated: () => void;
}

const EXERCISE_TYPES: Array<{
  id: LearningExerciseType;
  label: string;
  desc: string;
}> = [
  { id: 'qcm', label: 'QCM', desc: '4 choix guidés issus du cours' },
  { id: 'open', label: 'Question ouverte', desc: 'Réponse rédigée évaluée sur le sens' },
  { id: 'application', label: 'Exercice pratique', desc: 'Mise en situation professionnelle' },
  { id: 'calculation', label: 'Calcul', desc: 'Basé uniquement sur les formules du cours' },
  { id: 'case_study', label: 'Étude de cas', desc: 'Analyse structurée complète' },
];

const VERDICT_META: Record<
  AnswerVerdict,
  { label: string; colorClass: string; icon: typeof CheckCircle2 }
> = {
  correct: {
    label: 'Réponse correcte',
    colorClass: 'text-emerald-300',
    icon: CheckCircle2,
  },
  partial: {
    label: 'Réponse partielle',
    colorClass: 'text-amber-300',
    icon: AlertTriangle,
  },
  incorrect: {
    label: 'Réponse incorrecte',
    colorClass: 'text-red-300',
    icon: XCircle,
  },
  unverifiable: {
    label: 'Non vérifiable dans le cours publié',
    colorClass: 'text-sky-300',
    icon: HelpCircle,
  },
};

export function ExercisesModeView({
  catalog,
  currentUser,
  onRequireAuth,
  onJumpToRevision,
  onStatsUpdated,
}: ExercisesModeViewProps) {
  const domains = catalog.domains;

  const [domainId, setDomainId] = useState<string>(() => domains[0]?.id ?? '');
  const [chapter, setChapter] = useState<string>('');
  const [knowledgeId, setKnowledgeId] = useState<string>('');
  const [exerciseType, setExerciseType] = useState<LearningExerciseType>('qcm');

  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [currentQuestion, setCurrentQuestion] = useState<LearningQuestion | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [selectedOptionIndex, setSelectedOptionIndex] = useState<number | undefined>(
    undefined,
  );
  const [openAnswer, setOpenAnswer] = useState('');
  const [attempt, setAttempt] = useState<StudentExerciseAttempt | null>(null);

  useEffect(() => {
    if (domains.length === 0) {
      setDomainId('');
      setChapter('');
      setKnowledgeId('');
      return;
    }
    const validDom = domains.find((d) => d.id === domainId) ?? domains[0];
    if (validDom.id !== domainId) {
      setDomainId(validDom.id);
      setChapter('');
      setKnowledgeId('');
      return;
    }
    if (chapter && !validDom.chapters.some((c) => c.chapter === chapter)) {
      setChapter('');
      setKnowledgeId('');
    }
  }, [domains, domainId, chapter]);

  const activeDomain = useMemo(
    () => domains.find((d) => d.id === domainId) ?? domains[0] ?? null,
    [domains, domainId],
  );
  const chapters = activeDomain?.chapters ?? [];
  const activeChapterObj = useMemo(
    () => (chapter ? chapters.find((c) => c.chapter === chapter) ?? null : null),
    [chapters, chapter],
  );
  const itemsInScope = useMemo(
    () => (activeChapterObj ? activeChapterObj.items : chapters.flatMap((c) => c.items)),
    [activeChapterObj, chapters],
  );

  const hasCalculationMaterial = useMemo(() => {
    if (knowledgeId) {
      const target = itemsInScope.find((i) => i.id === knowledgeId);
      return Boolean(target && (target.formulas.length > 0 || target.practicalExamples.length > 0));
    }
    if (activeChapterObj) return activeChapterObj.hasCalculationMaterial;
    return chapters.some((c) => c.hasCalculationMaterial);
  }, [knowledgeId, itemsInScope, activeChapterObj, chapters]);

  const handleDomainChange = (nextId: string) => {
    setDomainId(nextId);
    setChapter('');
    setKnowledgeId('');
    setError(null);
  };

  const handleChapterChange = (nextChapter: string) => {
    setChapter(nextChapter);
    setKnowledgeId('');
    setError(null);
  };

  const handleGenerate = async () => {
    if (!activeDomain) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setGenerating(true);
    setError(null);
    setAttempt(null);
    setSelectedOptionIndex(undefined);
    setOpenAnswer('');
    setShowHint(false);

    try {
      const res = await learningClient.generateExercise({
        domainId: activeDomain.id,
        chapter: chapter || undefined,
        knowledgeId: knowledgeId || undefined,
        exerciseType,
      });
      setCurrentQuestion(res.question);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Impossible de générer l'exercice.",
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentQuestion) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }

    const isQcm = currentQuestion.exerciseType === 'qcm';
    if (isQcm && selectedOptionIndex === undefined) {
      setError('Sélectionne une option avant de valider.');
      return;
    }
    if (!isQcm && !openAnswer.trim()) {
      setError('Rédige ta réponse avant de soumettre.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await learningClient.submitExercise({
        questionId: currentQuestion.id,
        studentAnswer: isQcm
          ? currentQuestion.options?.[selectedOptionIndex ?? 0] ?? ''
          : openAnswer.trim(),
        selectedOptionIndex: isQcm ? selectedOptionIndex : undefined,
      });
      setAttempt(res.attempt);
      onStatsUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la correction.');
    } finally {
      setSubmitting(false);
    }
  };

  if (domains.length === 0) {
    return (
      <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348]/70 p-6 text-center text-xs text-[#9FB3D1]">
        Aucun domaine actif disponible pour générer des exercices.
      </div>
    );
  }

  const hasPublishedItemsInScope = itemsInScope.length > 0;

  return (
    <div className="space-y-5">
      {/* Exercise Config */}
      <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#0B2348]/75 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="ex-domain"
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[#9FB3D1]"
            >
              Domaine
            </label>
            <select
              id="ex-domain"
              value={activeDomain?.id ?? ''}
              onChange={(e) => handleDomainChange(e.target.value)}
              className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#061735] px-3 text-xs font-medium text-white focus:border-[#FFD700]/60 focus:outline-none"
            >
              {domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.publishedCount})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="ex-chapter"
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[#9FB3D1]"
            >
              Chapitre
            </label>
            <select
              id="ex-chapter"
              value={chapter}
              onChange={(e) => handleChapterChange(e.target.value)}
              className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#061735] px-3 text-xs font-medium text-white focus:border-[#FFD700]/60 focus:outline-none"
            >
              <option value="">Tous les chapitres publiés</option>
              {chapters.map((ch) => (
                <option key={ch.chapter} value={ch.chapter}>
                  {ch.chapter} ({ch.itemsCount})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="ex-notion"
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[#9FB3D1]"
            >
              Notion ciblée (optionnel)
            </label>
            <select
              id="ex-notion"
              value={knowledgeId}
              onChange={(e) => setKnowledgeId(e.target.value)}
              className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#061735] px-3 text-xs font-medium text-white focus:border-[#FFD700]/60 focus:outline-none"
            >
              <option value="">Toutes les notions du périmètre</option>
              {itemsInScope.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Exercise Type Picker */}
        <div>
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#9FB3D1]">
            Format d&apos;exercice
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {EXERCISE_TYPES.map((t) => {
              const active = exerciseType === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setExerciseType(t.id)}
                  className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-[#FFD700] bg-[#FFD700]/15 text-white'
                      : 'border-white/[0.08] bg-[#061735]/70 text-[#C3D1E6] hover:border-white/25 hover:text-white'
                  }`}
                >
                  <div className="text-xs font-semibold">{t.label}</div>
                  <div className="mt-0.5 text-[10px] leading-snug text-[#9FB3D1]">{t.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {!hasPublishedItemsInScope ? (
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            Aucune connaissance publiée dans ce domaine/chapitre pour le moment. Publie au moins une fiche dans ce périmètre pour générer des exercices.
          </div>
        ) : (
          exerciseType === 'calculation' &&
          !hasCalculationMaterial && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
              Ce périmètre de cours ne contient pas encore de formule publiée ou de données chiffrées suffisantes pour un calcul. Choisis un autre chapitre ou un autre type d&apos;exercice.
            </div>
          )
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-[11px] text-[#9FB3D1]">
            Construit strictement à partir des cours validés et publiés.
          </span>
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={
              generating ||
              !hasPublishedItemsInScope ||
              (exerciseType === 'calculation' && !hasCalculationMaterial)
            }
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FFD700] px-4 py-2 text-xs font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] disabled:opacity-50"
          >
            <PenTool className="h-4 w-4" aria-hidden="true" />
            <span>{generating ? 'Préparation en cours...' : "Générer l'exercice"}</span>
          </button>
        </div>
      </section>

      {error && (
        <div
          className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-xs text-red-200"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* Active Exercise Card */}
      {currentQuestion && (
        <section className="space-y-4 rounded-2xl border border-white/[0.1] bg-[#0B2348]/85 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3 text-xs">
            <div className="font-semibold text-[#FFD700]">
              {currentQuestion.domainName} · {currentQuestion.chapter} ·{' '}
              {EXERCISE_TYPES.find((t) => t.id === currentQuestion.exerciseType)?.label}
            </div>
            {currentQuestion.hint && (
              <button
                type="button"
                onClick={() => setShowHint((prev) => !prev)}
                className="text-[11px] font-medium text-[#C3D1E6] underline decoration-white/25 underline-offset-2 hover:text-white"
              >
                {showHint ? "Masquer l'indice" : 'Afficher un indice'}
              </button>
            )}
          </div>

          {showHint && currentQuestion.hint && (
            <div className="rounded-xl border border-[#FFD700]/20 bg-[#061735]/70 px-3.5 py-2.5 text-xs text-[#E2EAF6]">
              <span className="font-semibold text-[#FFD700]">Indice : </span>
              {currentQuestion.hint}
            </div>
          )}

          <div className="text-sm sm:text-[15px]">
            <MarkdownRenderer content={currentQuestion.question} />
          </div>

          {!attempt ? (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 pt-1">
              {currentQuestion.exerciseType === 'qcm' && currentQuestion.options ? (
                <div className="space-y-2">
                  {currentQuestion.options.map((opt, idx) => {
                    const selected = selectedOptionIndex === idx;
                    const letter = String.fromCharCode(65 + idx);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setSelectedOptionIndex(idx)}
                        className={`flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left text-xs transition-colors sm:text-sm ${
                          selected
                            ? 'border-[#FFD700] bg-[#FFD700]/15 text-white'
                            : 'border-white/[0.1] bg-[#061735]/70 text-[#E2EAF6] hover:border-white/25'
                        }`}
                      >
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold ${
                            selected
                              ? 'bg-[#FFD700] text-[#061735]'
                              : 'bg-[#0B2348] text-[#FFD700]'
                          }`}
                        >
                          {letter}
                        </span>
                        <span className="pt-0.5">{opt}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="student-open-answer"
                    className="mb-1.5 block text-xs font-medium text-[#C3D1E6]"
                  >
                    Ta réponse
                  </label>
                  <textarea
                    id="student-open-answer"
                    rows={4}
                    value={openAnswer}
                    onChange={(e) => setOpenAnswer(e.target.value)}
                    placeholder="Formule ta réponse avec tes propres mots ou présente les étapes de calcul..."
                    className="w-full rounded-xl border border-white/[0.12] bg-[#061735] p-3.5 text-xs text-white placeholder:text-[#9FB3D1]/70 focus:border-[#FFD700]/60 focus:outline-none sm:text-sm"
                  />
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FFD700] px-5 py-2 text-xs font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] disabled:opacity-50"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>{submitting ? 'Correction en cours...' : 'Valider ma réponse'}</span>
                </button>
              </div>
            </form>
          ) : (
            /* Intelligent Correction Panel */
            <div className="space-y-4 border-t border-white/[0.1] pt-4">
              {(() => {
                const meta = VERDICT_META[attempt.verdict];
                const Icon = meta.icon;
                return (
                  <div className={`flex items-center gap-2 text-sm font-bold ${meta.colorClass}`}>
                    <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span>{meta.label}</span>
                  </div>
                );
              })()}

              <div className="rounded-xl border border-white/[0.08] bg-[#061735]/70 p-3.5 text-xs sm:text-sm">
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#9FB3D1]">
                  Ta réponse
                </div>
                <p className="text-[#EDF2FA]">{attempt.studentAnswer}</p>
              </div>

              <div className="rounded-xl border border-[#FFD700]/25 bg-[#061735]/80 p-3.5 text-xs sm:text-sm">
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#FFD700]">
                  Réponse attendue
                </div>
                <MarkdownRenderer content={attempt.expectedAnswer} />
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#061735]/70 p-3.5 text-xs sm:text-sm">
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#FFD700]">
                  Explication pédagogique
                </div>
                <MarkdownRenderer content={attempt.explanation} />
              </div>

              {attempt.notionToReview && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.1] bg-[#061735]/60 px-3.5 py-2.5 text-xs">
                  <div>
                    <span className="text-[#9FB3D1]">Notion associée à réviser : </span>
                    <span className="font-semibold text-white">
                      {attempt.notionToReview.title}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJumpToRevision(attempt.notionToReview!.id)}
                    className="rounded-lg border border-[#FFD700]/40 px-3 py-1 font-semibold text-[#FFD700] hover:bg-[#FFD700]/10"
                  >
                    Ouvrir en Révision
                  </button>
                </div>
              )}

              {attempt.sources.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#9FB3D1]">
                    Sources vérifiées
                  </div>
                  {attempt.sources.map((src) => (
                    <SourceCitationCard
                      key={src.knowledgeId}
                      source={src}
                      onOpenInRevision={onJumpToRevision}
                    />
                  ))}
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  disabled={generating}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#FFD700] px-4 py-2 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D] disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Nouvel exercice</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
