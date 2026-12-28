import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Save,
  Send,
} from 'lucide-react';
import { examClient } from '../../services/examClient';
import type {
  ExamAnswerRecord,
  ExamQuestion,
  ExamQuestionType,
  SanitizedExamAttemptResponse,
} from '../../types';
import { MarkdownRenderer } from '../MarkdownRenderer';

interface ExamRunnerViewProps {
  initialSession: SanitizedExamAttemptResponse;
  onFinished: (result: SanitizedExamAttemptResponse) => void;
  onExitToList: () => void;
}

const QUESTION_TYPE_LABELS: Record<ExamQuestionType, string> = {
  qcm_single: 'QCM (réponse unique)',
  qcm_multi: 'QCM (réponses multiples)',
  short_answer: 'Réponse courte',
  calculation: 'Exercice de calcul',
  open: 'Question ouverte',
  case_study: 'Étude de cas pratique',
  table_document: 'Analyse de tableau / document',
};

type DraftAnswer = Pick<
  ExamAnswerRecord,
  'selectedOptionIndex' | 'selectedOptionIndices' | 'textAnswer'
>;

function formatTimer(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function isQuestionAnswered(q: ExamQuestion, draft?: DraftAnswer): boolean {
  if (!draft) return false;
  if (q.type === 'qcm_single') {
    return typeof draft.selectedOptionIndex === 'number' && draft.selectedOptionIndex >= 0;
  }
  if (q.type === 'qcm_multi') {
    return Array.isArray(draft.selectedOptionIndices) && draft.selectedOptionIndices.length > 0;
  }
  return Boolean(draft.textAnswer && draft.textAnswer.trim().length > 0);
}

export function ExamRunnerView({
  initialSession,
  onFinished,
  onExitToList,
}: ExamRunnerViewProps) {
  const [questions] = useState<ExamQuestion[]>(initialSession.questions);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, DraftAnswer>>(() => {
    const seeded: Record<string, DraftAnswer> = {};
    for (const [qid, rec] of Object.entries(initialSession.attempt.answers ?? {})) {
      seeded[qid] = {
        selectedOptionIndex: rec.selectedOptionIndex,
        selectedOptionIndices: rec.selectedOptionIndices,
        textAnswer: rec.textAnswer,
      };
    }
    return seeded;
  });

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(
    initialSession.remainingSeconds,
  );
  const [savingStatus, setSavingStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const submittedOnceRef = useRef(false);
  const dirtyRef = useRef(false);

  const attemptId = initialSession.attempt.id;

  const performAutoSave = useCallback(async () => {
    if (submittedOnceRef.current || !dirtyRef.current) return;
    dirtyRef.current = false;
    setSavingStatus('saving');
    try {
      const res = await examClient.autoSaveAnswers(attemptId, answersRef.current);
      setSavingStatus('saved');
      setLastSavedAt(
        new Date(res.savedAt).toLocaleTimeString('fr-FR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      );
      if (typeof res.remainingSeconds === 'number') {
        setRemainingSeconds(res.remainingSeconds);
      }
    } catch (err) {
      dirtyRef.current = true;
      const msg = err instanceof Error ? err.message : 'Échec de sauvegarde automatique.';
      if (msg.toLowerCase().includes('temps écoulé')) {
        submittedOnceRef.current = true;
        try {
          const finalState = await examClient.getAttempt(attemptId);
          onFinished(finalState);
        } catch {
          setErrorMsg(msg);
        }
        return;
      }
      setSavingStatus('error');
    }
  }, [attemptId, onFinished]);

  const handleSubmitExam = useCallback(
    async (autoSubmitted = false) => {
      if (submittedOnceRef.current) return;
      submittedOnceRef.current = true;
      setSubmitting(true);
      setErrorMsg(null);
      try {
        const res = await examClient.submitAttempt(attemptId, {
          answers: answersRef.current,
          autoSubmitted,
        });
        onFinished(res);
      } catch (err) {
        submittedOnceRef.current = false;
        setSubmitting(false);
        setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la soumission.');
      }
    },
    [attemptId, onFinished],
  );

  // Server-anchored deadline countdown
  useEffect(() => {
    if (!initialSession.attempt.serverDeadlineAt) return;
    const serverOffsetMs = new Date(initialSession.serverNow).getTime() - Date.now();
    const deadlineMs = new Date(initialSession.attempt.serverDeadlineAt).getTime();

    const tick = () => {
      const approxServerNow = Date.now() + serverOffsetMs;
      const secs = Math.max(0, Math.floor((deadlineMs - approxServerNow) / 1000));
      setRemainingSeconds(secs);
      if (secs <= 0 && !submittedOnceRef.current) {
        void handleSubmitExam(true);
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [handleSubmitExam, initialSession.attempt.serverDeadlineAt, initialSession.serverNow]);

  // Debounced auto-save after answer edits + periodic sync every 15s
  useEffect(() => {
    const periodic = setInterval(() => {
      void performAutoSave();
    }, 15_000);
    return () => clearInterval(periodic);
  }, [performAutoSave]);

  const updateAnswer = useCallback(
    (questionId: string, nextValue: DraftAnswer) => {
      dirtyRef.current = true;
      setAnswers((prev) => ({
        ...prev,
        [questionId]: nextValue,
      }));
    },
    [],
  );

  useEffect(() => {
    if (!dirtyRef.current) return;
    const t = setTimeout(() => {
      void performAutoSave();
    }, 1200);
    return () => clearTimeout(t);
  }, [answers, performAutoSave]);

  const currentQuestion = questions[currentIdx];
  const answeredCount = useMemo(
    () => questions.filter((q) => isQuestionAnswered(q, answers[q.id])).length,
    [answers, questions],
  );

  if (!currentQuestion) {
    return (
      <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-6 text-center text-xs text-[#C3D1E6]">
        Aucune question dans cet examen.
      </div>
    );
  }

  const draft = answers[currentQuestion.id] ?? {};
  const isCriticalTime = remainingSeconds !== null && remainingSeconds <= 30;
  const isLowTime = remainingSeconds !== null && remainingSeconds > 30 && remainingSeconds <= 120;

  return (
    <div className="space-y-4">
      {/* Recovery Banner */}
      {initialSession.recovered && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-[#FFD700]/35 bg-[#FFD700]/10 px-4 py-2.5 text-xs text-[#FFE875]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#FFD700]" aria-hidden="true" />
          <span>
            Session récupérée automatiquement : tes réponses précédentes et le temps restant contrôlé par le serveur ont été restaurés.
          </span>
        </div>
      )}

      {/* Top Exam Control & Server Timer Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.1] bg-[#0B2348] px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#FFD700]">
            {initialSession.exam.mode === 'official' ? 'Examen officiel' : 'Examen personnel'} ·{' '}
            {initialSession.exam.domainName}
          </div>
          <h2 className="truncate text-base font-bold text-white sm:text-lg">
            {initialSession.exam.title}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#9FB3D1]">
            <span className="tabular-nums">
              Répondu : <strong className="text-white">{answeredCount}</strong> / {questions.length}
            </span>
            <span className="tabular-nums">
              Barème total : <strong className="text-white">{initialSession.exam.totalPoints} pts</strong>
            </span>
            <span className="inline-flex items-center gap-1">
              <Save className="h-3 w-3 text-[#FFD700]" aria-hidden="true" />
              {savingStatus === 'saving'
                ? 'Sauvegarde...'
                : savingStatus === 'error'
                  ? 'Hors ligne (réessai auto)'
                  : lastSavedAt
                    ? `Enregistré à ${lastSavedAt}`
                    : 'Sauvegarde auto active'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {remainingSeconds !== null && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-bold tabular-nums ${
                isCriticalTime
                  ? 'border-red-400/60 bg-red-500/20 text-red-200'
                  : isLowTime
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                    : 'border-[#FFD700]/35 bg-[#061735] text-[#FFD700]'
              }`}
              aria-live="polite"
            >
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formatTimer(remainingSeconds)}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              void performAutoSave();
              onExitToList();
            }}
            className="min-h-[40px] rounded-xl border border-white/[0.14] px-3 text-xs font-medium text-[#C3D1E6] hover:border-white/30 hover:text-white"
          >
            Quitter
          </button>
        </div>
      </div>

      {/* Time Warning */}
      {(isCriticalTime || isLowTime) && (
        <div
          role="alert"
          className={`flex items-center gap-2.5 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            isCriticalTime
              ? 'border-red-400/50 bg-red-500/15 text-red-200'
              : 'border-amber-400/40 bg-amber-500/10 text-amber-200'
          }`}
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {isCriticalTime
              ? 'Moins de 30 secondes restantes ! La copie sera soumise automatiquement à la fin du compte à rebours.'
              : 'Moins de 2 minutes restantes avant la soumission automatique.'}
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-4 py-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Question Navigator Grid */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#081C3F] p-3">
        <div className="mb-2 flex items-center justify-between text-[11px] text-[#9FB3D1]">
          <span>Navigation des questions</span>
          <span className="tabular-nums">
            Question {currentIdx + 1} sur {questions.length}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {questions.map((q, idx) => {
            const answered = isQuestionAnswered(q, answers[q.id]);
            const isCurrent = idx === currentIdx;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => setCurrentIdx(idx)}
                className={`flex h-9 min-w-[38px] items-center justify-center rounded-lg border px-2 text-xs font-semibold tabular-nums transition-colors ${
                  isCurrent
                    ? 'border-[#FFD700] bg-[#FFD700] text-[#061735]'
                    : answered
                      ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:border-emerald-300'
                      : 'border-white/[0.12] bg-[#061735] text-[#C3D1E6] hover:border-white/30'
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Question Stage */}
      <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
          <div className="text-xs font-semibold text-[#FFD700]">
            Question {currentIdx + 1} · {QUESTION_TYPE_LABELS[currentQuestion.type]}
          </div>
          <div className="flex items-center gap-3 text-xs text-[#9FB3D1]">
            <span>Chapitre : {currentQuestion.chapter}</span>
            <span className="font-semibold text-white tabular-nums">
              {currentQuestion.points} pt{currentQuestion.points > 1 ? 's' : ''}
            </span>
          </div>
        </div>

        {/* Prompt rendered cleanly with KaTeX & Markdown */}
        <div className="text-sm leading-relaxed text-white sm:text-[15px]">
          <MarkdownRenderer content={currentQuestion.prompt} />
        </div>

        {/* Table or Document Excerpt */}
        {currentQuestion.tableMarkdown && (
          <div className="rounded-xl border border-white/[0.1] bg-[#061735] p-3">
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#FFD700]">
              Document / Tableau de référence
            </div>
            <MarkdownRenderer content={currentQuestion.tableMarkdown} />
          </div>
        )}

        {currentQuestion.attachmentNote && (
          <div className="rounded-xl border border-white/[0.1] bg-[#061735] px-3.5 py-2.5 text-xs text-[#C3D1E6]">
            <span className="font-semibold text-[#FFD700]">Note de document : </span>
            {currentQuestion.attachmentNote}
          </div>
        )}

        {/* Answer Input Area */}
        {currentQuestion.type === 'qcm_single' && Array.isArray(currentQuestion.options) && (
          <div className="space-y-2 pt-1" role="radiogroup" aria-label="Choix de réponse">
            {currentQuestion.options.map((opt, idx) => {
              const selected = draft.selectedOptionIndex === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() =>
                    updateAnswer(currentQuestion.id, { selectedOptionIndex: idx })
                  }
                  className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors ${
                    selected
                      ? 'border-[#FFD700] bg-[#FFD700]/12 text-white'
                      : 'border-white/[0.1] bg-[#061735]/80 text-[#E2EAF6] hover:border-white/25'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${
                      selected
                        ? 'border-[#FFD700] bg-[#FFD700] text-[#061735]'
                        : 'border-white/30 text-[#9FB3D1]'
                    }`}
                  >
                    {String.fromCharCode(65 + idx)}
                  </span>
                  <span className="flex-1">{opt}</span>
                </button>
              );
            })}
          </div>
        )}

        {currentQuestion.type === 'qcm_multi' && Array.isArray(currentQuestion.options) && (
          <div className="space-y-2 pt-1" role="group" aria-label="Choix multiples">
            <p className="text-[11px] text-[#9FB3D1]">
              Plusieurs réponses peuvent être exactes. Coche toutes les bonnes propositions.
            </p>
            {currentQuestion.options.map((opt, idx) => {
              const currentIndices = draft.selectedOptionIndices ?? [];
              const checked = currentIndices.includes(idx);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    const nextSet = checked
                      ? currentIndices.filter((i) => i !== idx)
                      : [...currentIndices, idx].sort((a, b) => a - b);
                    updateAnswer(currentQuestion.id, { selectedOptionIndices: nextSet });
                  }}
                  className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors ${
                    checked
                      ? 'border-[#FFD700] bg-[#FFD700]/12 text-white'
                      : 'border-white/[0.1] bg-[#061735]/80 text-[#E2EAF6] hover:border-white/25'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-xs font-bold ${
                      checked
                        ? 'border-[#FFD700] bg-[#FFD700] text-[#061735]'
                        : 'border-white/30 text-transparent'
                    }`}
                  >
                    ✓
                  </span>
                  <span className="flex-1">{opt}</span>
                </button>
              );
            })}
          </div>
        )}

        {currentQuestion.type === 'short_answer' && (
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#C3D1E6]">Ta réponse courte</label>
            <input
              type="text"
              value={draft.textAnswer ?? ''}
              onChange={(e) =>
                updateAnswer(currentQuestion.id, { textAnswer: e.target.value })
              }
              placeholder="Saisis le terme, la notion ou la réponse attendue..."
              className="min-h-[46px] w-full rounded-xl border border-white/[0.14] bg-[#061735] px-4 text-sm text-white placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none"
            />
          </div>
        )}

        {currentQuestion.type === 'calculation' && (
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#C3D1E6]">
              Résultat et démarche de calcul
              {currentQuestion.numericUnit ? ` (${currentQuestion.numericUnit})` : ''}
            </label>
            <textarea
              rows={4}
              value={draft.textAnswer ?? ''}
              onChange={(e) =>
                updateAnswer(currentQuestion.id, { textAnswer: e.target.value })
              }
              placeholder="Indique ton calcul détaillé et le résultat numérique final..."
              className="w-full rounded-xl border border-white/[0.14] bg-[#061735] p-3.5 text-sm text-white placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none"
            />
          </div>
        )}

        {(currentQuestion.type === 'open' ||
          currentQuestion.type === 'case_study' ||
          currentQuestion.type === 'table_document') && (
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#C3D1E6]">Ta réponse rédigée</label>
            <textarea
              rows={6}
              value={draft.textAnswer ?? ''}
              onChange={(e) =>
                updateAnswer(currentQuestion.id, { textAnswer: e.target.value })
              }
              placeholder="Rédige ton analyse complète en t'appuyant sur les notions du cours..."
              className="w-full rounded-xl border border-white/[0.14] bg-[#061735] p-3.5 text-sm text-white placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Prev / Next / Submit Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
          disabled={currentIdx === 0}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/[0.14] bg-[#0B2348] px-4 text-xs font-semibold text-white transition-colors hover:border-white/30 disabled:opacity-40"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Précédente</span>
        </button>

        <div className="flex items-center gap-2.5">
          {currentIdx < questions.length - 1 ? (
            <button
              type="button"
              onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0B2348] border border-[#FFD700]/40 px-4 text-xs font-semibold text-[#FFD700] transition-colors hover:bg-[#FFD700]/10"
            >
              <span>Suivante</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}

          <button
            type="button"
            disabled={submitting}
            onClick={() => setConfirmSubmitOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#FFD700] px-5 text-xs font-bold text-[#061735] transition-colors hover:bg-[#FFE44D] disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Envoi...' : 'Soumettre l’examen'}</span>
          </button>
        </div>
      </div>

      {/* Submit Confirmation Modal */}
      {confirmSubmitOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/[0.14] bg-[#081C3F] p-5 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white">Confirmer la soumission</h3>
            <p className="text-xs leading-relaxed text-[#C3D1E6]">
              Tu as répondu à <strong className="text-white">{answeredCount}</strong> question(s) sur{' '}
              <strong className="text-white">{questions.length}</strong>. Une fois soumis, tu ne pourras plus modifier cette tentative.
            </p>
            {answeredCount < questions.length && (
              <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                Attention : {questions.length - answeredCount} question(s) n&apos;ont pas encore de réponse.
              </div>
            )}
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(false)}
                className="min-h-[40px] rounded-xl border border-white/[0.14] px-4 text-xs font-medium text-[#C3D1E6] hover:text-white"
              >
                Continuer l&apos;examen
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setConfirmSubmitOpen(false);
                  void handleSubmitExam(false);
                }}
                className="min-h-[40px] rounded-xl bg-[#FFD700] px-4 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
              >
                Valider et soumettre
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
