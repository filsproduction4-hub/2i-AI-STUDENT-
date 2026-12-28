import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  HelpCircle,
  RotateCcw,
  Send,
  XCircle,
} from 'lucide-react';
import { learningClient } from '../../services/learningClient';
import type {
  AnswerVerdict,
  LearningCatalogResponse,
  LearningDifficulty,
  StudentExerciseAttempt,
  StudentQuizSessionState,
  TeacherUser,
} from '../../types';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { SourceCitationCard } from './SourceCitationCard';

interface QuizModeViewProps {
  catalog: LearningCatalogResponse;
  currentUser: TeacherUser | null;
  onRequireAuth: () => void;
  onJumpToRevision: (knowledgeId: string) => void;
  onOpenHistory: () => void;
  onStatsUpdated: () => void;
}

const QUESTION_COUNTS = [3, 5, 8, 10];

const DIFFICULTIES: Array<{ id: LearningDifficulty; label: string }> = [
  { id: 'facile', label: 'Facile' },
  { id: 'moyen', label: 'Moyen' },
  { id: 'difficile', label: 'Difficile' },
];

const VERDICT_DISPLAY: Record<
  AnswerVerdict,
  { label: string; colorClass: string; icon: typeof CheckCircle2 }
> = {
  correct: { label: 'Correcte', colorClass: 'text-emerald-300', icon: CheckCircle2 },
  partial: { label: 'Partielle', colorClass: 'text-amber-300', icon: AlertTriangle },
  incorrect: { label: 'Incorrecte', colorClass: 'text-red-300', icon: XCircle },
  unverifiable: {
    label: 'Non vérifiable dans le cours',
    colorClass: 'text-sky-300',
    icon: HelpCircle,
  },
};

export function QuizModeView({
  catalog,
  currentUser,
  onRequireAuth,
  onJumpToRevision,
  onOpenHistory,
  onStatsUpdated,
}: QuizModeViewProps) {
  const domains = catalog.domains;

  const [domainId, setDomainId] = useState<string>(() => domains[0]?.id ?? '');
  const [chapter, setChapter] = useState<string>('');
  const [questionCount, setQuestionCount] = useState<number>(3);
  const [difficulty, setDifficulty] = useState<LearningDifficulty>('moyen');

  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [session, setSession] = useState<StudentQuizSessionState | null>(null);
  const [nextSessionSnapshot, setNextSessionSnapshot] =
    useState<StudentQuizSessionState | null>(null);
  const [lastAttempt, setLastAttempt] = useState<StudentExerciseAttempt | null>(null);
  const [selectedOptionIndex, setSelectedOptionIndex] = useState<number | undefined>(
    undefined,
  );
  const [openAnswer, setOpenAnswer] = useState('');

  useEffect(() => {
    if (domains.length === 0) {
      setDomainId('');
      setChapter('');
      return;
    }
    const validDom = domains.find((d) => d.id === domainId) ?? domains[0];
    if (validDom.id !== domainId) {
      setDomainId(validDom.id);
      setChapter('');
      return;
    }
    if (chapter && !validDom.chapters.some((c) => c.chapter === chapter)) {
      setChapter('');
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

  const supportsDifficulty = useMemo(() => {
    if (activeChapterObj) return activeChapterObj.supportsDifficulty;
    return chapters.some((c) => c.supportsDifficulty);
  }, [activeChapterObj, chapters]);

  const handleDomainChange = (nextId: string) => {
    setDomainId(nextId);
    setChapter('');
    setError(null);
  };

  const handleStartQuiz = async () => {
    if (!activeDomain) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }

    setStarting(true);
    setError(null);
    setLastAttempt(null);
    setNextSessionSnapshot(null);
    setSelectedOptionIndex(undefined);
    setOpenAnswer('');

    try {
      const res = await learningClient.startQuiz({
        domainId: activeDomain.id,
        chapter: chapter || undefined,
        questionCount,
        difficulty: supportsDifficulty ? difficulty : undefined,
      });
      setSession(res.session);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Impossible de démarrer l'interrogation.",
      );
    } finally {
      setStarting(false);
    }
  };

  const handleAnswerQuestion = async (e: FormEvent) => {
    e.preventDefault();
    if (!session || !session.currentQuestion) return;

    const q = session.currentQuestion;
    const isQcm = q.exerciseType === 'qcm';
    if (isQcm && selectedOptionIndex === undefined) {
      setError('Sélectionne une réponse avant de valider.');
      return;
    }
    if (!isQcm && !openAnswer.trim()) {
      setError('Rédige ta réponse avant de valider.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await learningClient.answerQuizQuestion(session.id, {
        studentAnswer: isQcm
          ? q.options?.[selectedOptionIndex ?? 0] ?? ''
          : openAnswer.trim(),
        selectedOptionIndex: isQcm ? selectedOptionIndex : undefined,
      });
      // Keep current question visible while showing immediate correction,
      // then advance cleanly when student clicks "Question suivante".
      setLastAttempt(res.attempt);
      setNextSessionSnapshot(res.session);
      onStatsUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la correction.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdvanceNext = () => {
    if (!nextSessionSnapshot) return;
    setSession(nextSessionSnapshot);
    setNextSessionSnapshot(null);
    setLastAttempt(null);
    setSelectedOptionIndex(undefined);
    setOpenAnswer('');
    setError(null);
  };

  const handleReset = () => {
    setSession(null);
    setNextSessionSnapshot(null);
    setLastAttempt(null);
    setSelectedOptionIndex(undefined);
    setOpenAnswer('');
    setError(null);
  };

  if (domains.length === 0) {
    return (
      <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348]/70 p-6 text-center text-xs text-[#9FB3D1]">
        Aucun domaine actif disponible pour lancer une interrogation.
      </div>
    );
  }

  const publishedInScopeCount = activeChapterObj
    ? activeChapterObj.itemsCount
    : activeDomain?.publishedCount ?? 0;
  const hasPublishedInScope = publishedInScopeCount > 0;

  // Completed summary screen
  if (session && session.status === 'completed' && !lastAttempt) {
    const denominator = session.answeredCount || 1;
    const scorePct = Math.round(
      ((session.correctCount + session.partialCount * 0.5) / denominator) * 100,
    );

    return (
      <section className="space-y-5 rounded-2xl border border-white/[0.1] bg-[#0B2348]/85 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-3">
            <Award className="h-7 w-7 text-[#FFD700]" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-bold text-white">Interrogation terminée</h2>
              <p className="text-xs text-[#9FB3D1]">
                {session.domainName} · {session.chapter}
                {session.difficulty ? ` · Niveau ${session.difficulty}` : ''}
              </p>
            </div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-bold text-[#FFD700] tabular-nums">{scorePct}%</div>
            <div className="text-[11px] text-[#9FB3D1]">Taux de réussite</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#061735]/80 p-3.5">
            <div className="text-xs text-[#9FB3D1]">Questions</div>
            <div className="mt-1 text-xl font-bold text-white tabular-nums">
              {session.answeredCount}/{session.totalQuestions}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#061735]/80 p-3.5">
            <div className="text-xs text-[#9FB3D1]">Correctes</div>
            <div className="mt-1 text-xl font-bold text-emerald-300 tabular-nums">
              {session.correctCount}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#061735]/80 p-3.5">
            <div className="text-xs text-[#9FB3D1]">Partielles</div>
            <div className="mt-1 text-xl font-bold text-amber-300 tabular-nums">
              {session.partialCount}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#061735]/80 p-3.5">
            <div className="text-xs text-[#9FB3D1]">Incorrectes</div>
            <div className="mt-1 text-xl font-bold text-red-300 tabular-nums">
              {session.incorrectCount}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onOpenHistory}
            className="rounded-xl border border-white/[0.14] px-4 py-2 text-xs font-semibold text-white hover:bg-white/[0.06]"
          >
            Revoir le détail dans Mon historique
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-2 rounded-xl bg-[#FFD700] px-4 py-2 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nouvelle interrogation</span>
          </button>
        </div>
      </section>
    );
  }

  // Active progressive 1-question-at-a-time screen
  if (session && session.currentQuestion) {
    const q = session.currentQuestion;
    const progressPct = Math.round(
      ((session.currentIndex + (lastAttempt ? 1 : 0)) / session.totalQuestions) * 100,
    );
    const isLastQuestion =
      nextSessionSnapshot?.status === 'completed' ||
      session.currentIndex + 1 >= session.totalQuestions;

    return (
      <section className="space-y-4 rounded-2xl border border-white/[0.1] bg-[#0B2348]/85 p-5">
        {/* Progress Header */}
        <div className="space-y-2 border-b border-white/[0.08] pb-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#FFD700]">
              Question {session.currentIndex + 1} sur {session.totalQuestions}
            </span>
            <span className="text-[#9FB3D1]">
              {session.domainName} · {q.chapter}
              {session.difficulty ? ` · ${session.difficulty}` : ''}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#061735]">
            <div
              className="h-full bg-[#FFD700] transition-all duration-300"
              style={{ width: `${Math.max(8, progressPct)}%` }}
            />
          </div>
        </div>

        <div className="text-sm sm:text-[15px]">
          <MarkdownRenderer content={q.question} />
        </div>

        {error && (
          <p className="text-xs font-medium text-red-300" role="alert">
            {error}
          </p>
        )}

        {!lastAttempt ? (
          <form onSubmit={(e) => void handleAnswerQuestion(e)} className="space-y-4">
            {q.exerciseType === 'qcm' && q.options ? (
              <div className="space-y-2">
                {q.options.map((opt, idx) => {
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
              <textarea
                rows={4}
                value={openAnswer}
                onChange={(e) => setOpenAnswer(e.target.value)}
                placeholder="Écris ta réponse avec précision..."
                aria-label="Réponse à la question de l'interrogation"
                className="w-full rounded-xl border border-white/[0.12] bg-[#061735] p-3.5 text-xs text-white placeholder:text-[#9FB3D1]/70 focus:border-[#FFD700]/60 focus:outline-none sm:text-sm"
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="text-xs text-[#9FB3D1] hover:text-white"
              >
                Quitter l&apos;interrogation
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FFD700] px-5 py-2 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D] disabled:opacity-50"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? 'Correction...' : 'Valider cette réponse'}</span>
              </button>
            </div>
          </form>
        ) : (
          /* Immediate Intelligent Correction before advancing */
          <div className="space-y-4 border-t border-white/[0.1] pt-4">
            {(() => {
              const meta = VERDICT_DISPLAY[lastAttempt.verdict];
              const Icon = meta.icon;
              return (
                <div className={`flex items-center gap-2 text-sm font-bold ${meta.colorClass}`}>
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{meta.label}</span>
                </div>
              );
            })()}

            <div className="rounded-xl border border-[#FFD700]/25 bg-[#061735]/80 p-3.5 text-xs sm:text-sm">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#FFD700]">
                Réponse attendue
              </div>
              <MarkdownRenderer content={lastAttempt.expectedAnswer} />
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#061735]/70 p-3.5 text-xs sm:text-sm">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#FFD700]">
                Explication
              </div>
              <MarkdownRenderer content={lastAttempt.explanation} />
            </div>

            {lastAttempt.notionToReview && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.1] bg-[#061735]/60 px-3.5 py-2.5 text-xs">
                <span>
                  Notion à revoir :{' '}
                  <strong className="text-white">{lastAttempt.notionToReview.title}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => onJumpToRevision(lastAttempt.notionToReview!.id)}
                  className="rounded-lg border border-[#FFD700]/40 px-2.5 py-1 text-[11px] font-semibold text-[#FFD700] hover:bg-[#FFD700]/10"
                >
                  Réviser
                </button>
              </div>
            )}

            {lastAttempt.sources.length > 0 && (
              <div className="space-y-2">
                {lastAttempt.sources.map((src) => (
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
                onClick={handleAdvanceNext}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FFD700] px-5 py-2 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D]"
              >
                <span>{isLastQuestion ? 'Voir le bilan final' : 'Question suivante'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </section>
    );
  }

  // Configuration screen
  return (
    <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#0B2348]/75 p-5">
      <div>
        <h2 className="text-base font-bold text-white">Configurer une interrogation</h2>
        <p className="mt-1 text-xs text-[#9FB3D1]">
          Les questions s&apos;affichent progressivement une par une avec correction immédiate basée uniquement sur les cours publiés.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="quiz-domain"
            className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[#9FB3D1]"
          >
            Domaine
          </label>
          <select
            id="quiz-domain"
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
            htmlFor="quiz-chapter"
            className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[#9FB3D1]"
          >
            Chapitre
          </label>
          <select
            id="quiz-chapter"
            value={chapter}
            onChange={(e) => setChapter(e.target.value)}
            className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#061735] px-3 text-xs font-medium text-white focus:border-[#FFD700]/60 focus:outline-none"
          >
            <option value="">Tout le domaine</option>
            {chapters.map((ch) => (
              <option key={ch.chapter} value={ch.chapter}>
                {ch.chapter} ({ch.itemsCount})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#9FB3D1]">
            Nombre de questions
          </div>
          <div className="flex flex-wrap gap-2">
            {QUESTION_COUNTS.map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => setQuestionCount(cnt)}
                className={`h-10 min-w-[54px] rounded-xl border px-3 text-xs font-semibold tabular-nums transition-colors ${
                  questionCount === cnt
                    ? 'border-[#FFD700] bg-[#FFD700]/15 text-[#FFD700]'
                    : 'border-white/[0.1] bg-[#061735]/70 text-[#C3D1E6] hover:text-white'
                }`}
              >
                {cnt}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#9FB3D1]">
            Niveau de difficulté
          </div>
          {supportsDifficulty ? (
            <div className="flex flex-wrap gap-2">
              {DIFFICULTIES.map((diff) => (
                <button
                  key={diff.id}
                  type="button"
                  onClick={() => setDifficulty(diff.id)}
                  className={`h-10 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                    difficulty === diff.id
                      ? 'border-[#FFD700] bg-[#FFD700]/15 text-[#FFD700]'
                      : 'border-white/[0.1] bg-[#061735]/70 text-[#C3D1E6] hover:text-white'
                  }`}
                >
                  {diff.label}
                </button>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-white/[0.08] bg-[#061735]/60 px-3 py-2 text-[11px] text-[#9FB3D1]">
              Le périmètre choisi contient peu de notions détaillées : le mode standard sans niveau artificiel est appliqué automatiquement.
            </p>
          )}
        </div>
      </div>

      {!hasPublishedInScope && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          Aucune connaissance publiée dans ce domaine/chapitre pour le moment. Publie au moins une fiche avant de lancer une interrogation.
        </div>
      )}

      {error && (
        <p className="text-xs font-medium text-red-300" role="alert">
          {error}
        </p>
      )}

      <div className="flex justify-end pt-1">
        <button
          type="button"
          onClick={() => void handleStartQuiz()}
          disabled={starting || !hasPublishedInScope}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FFD700] px-5 py-2 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D] disabled:opacity-50"
        >
          <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
          <span>{starting ? 'Génération...' : "Démarrer l'interrogation"}</span>
        </button>
      </div>
    </section>
  );
}
