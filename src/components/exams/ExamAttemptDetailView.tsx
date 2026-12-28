import { ArrowLeft, CheckCircle2, Clock, Lock, XCircle } from 'lucide-react';
import type { SanitizedExamAttemptResponse } from '../../types';
import { SourceCitationCard } from '../learn/SourceCitationCard';
import { MarkdownRenderer } from '../MarkdownRenderer';

interface ExamAttemptDetailViewProps {
  data: SanitizedExamAttemptResponse;
  onBack: () => void;
}

export function ExamAttemptDetailView({ data, onBack }: ExamAttemptDetailViewProps) {
  const { attempt, exam, questions, answersHiddenUntilClose } = data;
  const passed = attempt.percentage >= exam.passingScorePct && attempt.pendingManualCount === 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/[0.14] bg-[#0B2348] px-3.5 text-xs font-medium text-[#C3D1E6] hover:border-[#FFD700]/40 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Retour</span>
        </button>

        <div className="text-xs text-[#9FB3D1]">
          Tentative #{attempt.attemptNumber} · Soumise le{' '}
          {attempt.submittedAt
            ? new Date(attempt.submittedAt).toLocaleString('fr-FR')
            : new Date(attempt.updatedAt).toLocaleString('fr-FR')}
        </div>
      </div>

      {/* Main Score Summary */}
      <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#FFD700]">
              {exam.mode === 'official' ? 'Résultat examen officiel' : 'Résultat examen personnel'} ·{' '}
              {exam.domainName}
            </div>
            <h2 className="mt-0.5 text-lg font-bold text-white sm:text-xl">{exam.title}</h2>
            {attempt.autoSubmitted && (
              <p className="mt-1 text-xs text-amber-200">
                Copie soumise automatiquement à l&apos;expiration du temps imparti.
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-[#FFD700]/35 bg-[#061735] px-5 py-3 text-right">
            <div className="text-2xl font-extrabold text-[#FFD700] tabular-nums">
              {attempt.scoreEarned} / {attempt.scoreMax}
            </div>
            <div className="text-xs font-semibold text-white tabular-nums">
              {attempt.percentage}% ·{' '}
              {attempt.pendingManualCount > 0 ? (
                <span className="text-amber-300">Correction partielle</span>
              ) : passed ? (
                <span className="text-emerald-300">Réussi (seuil {exam.passingScorePct}%)</span>
              ) : (
                <span className="text-red-300">À renforcer (seuil {exam.passingScorePct}%)</span>
              )}
            </div>
          </div>
        </div>

        {/* Stat Metrics Grid */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-3">
            <div className="text-[11px] text-[#9FB3D1]">Bonnes</div>
            <div className="mt-0.5 text-lg font-bold text-emerald-300 tabular-nums">
              {attempt.correctCount}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-3">
            <div className="text-[11px] text-[#9FB3D1]">Partielles</div>
            <div className="mt-0.5 text-lg font-bold text-[#FFD700] tabular-nums">
              {attempt.partialCount}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-3">
            <div className="text-[11px] text-[#9FB3D1]">Erreurs</div>
            <div className="mt-0.5 text-lg font-bold text-red-300 tabular-nums">
              {attempt.incorrectCount}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-3">
            <div className="text-[11px] text-[#9FB3D1]">Sans réponse</div>
            <div className="mt-0.5 text-lg font-bold text-[#C3D1E6] tabular-nums">
              {attempt.unansweredCount}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-3">
            <div className="text-[11px] text-[#9FB3D1]">Attente prof</div>
            <div className="mt-0.5 text-lg font-bold text-amber-300 tabular-nums">
              {attempt.pendingManualCount}
            </div>
          </div>
        </div>

        {/* Chapter Breakdown */}
        {attempt.chapterBreakdown.length > 0 && (
          <div className="border-t border-white/[0.08] pt-3">
            <div className="mb-2 text-xs font-semibold text-white">Analyse par chapitre</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {attempt.chapterBreakdown.map((ch) => (
                <div
                  key={ch.chapter}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#061735] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-white">{ch.chapter}</div>
                    <div className="text-[11px] text-[#9FB3D1]">
                      {ch.status === 'mastered'
                        ? 'Chapitre maîtrisé'
                        : ch.status === 'pending_manual'
                          ? 'Correction en attente'
                          : 'Chapitre à réviser'}
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="font-bold text-[#FFD700]">
                      {ch.pointsEarned}/{ch.pointsMax} pts
                    </div>
                    <div className="text-[11px] text-[#9FB3D1]">{ch.percentage}%</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Confidentiality Notice */}
      {answersHiddenUntilClose && (
        <div className="flex items-start gap-3 rounded-2xl border border-[#FFD700]/30 bg-[#0B2348] p-4 text-xs text-[#E2EAF6]">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#FFD700]" aria-hidden="true" />
          <div>
            <div className="font-semibold text-white">
              Corrigé officiel protégé jusqu&apos;à la clôture
            </div>
            <p className="mt-0.5 text-[#9FB3D1]">
              Conformément aux paramètres définis par ton enseignant, les réponses attendues et explications détaillées seront déverrouillées automatiquement après la clôture officielle de cet examen.
            </p>
          </div>
        </div>
      )}

      {/* Question-by-Question Review */}
      <div className="space-y-4">
        {questions.map((q, idx) => {
          const ans = attempt.answers[q.id];
          const isPending = ans?.gradingStatus === 'pending_manual';
          const isCorrect = ans?.verdict === 'correct';
          const isPartial = ans?.verdict === 'partial';

          let studentDisplay = 'Aucune réponse fournie';
          if (q.type === 'qcm_single' && typeof ans?.selectedOptionIndex === 'number' && q.options) {
            studentDisplay = q.options[ans.selectedOptionIndex] ?? 'Option sélectionnée';
          } else if (
            q.type === 'qcm_multi' &&
            Array.isArray(ans?.selectedOptionIndices) &&
            ans.selectedOptionIndices.length > 0 &&
            q.options
          ) {
            studentDisplay = ans.selectedOptionIndices
              .map((i) => q.options?.[i])
              .filter(Boolean)
              .join(' · ');
          } else if (ans?.textAnswer?.trim()) {
            studentDisplay = ans.textAnswer;
          }

          return (
            <div
              key={q.id}
              className="rounded-2xl border border-white/[0.1] bg-[#0B2348]/90 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  {isPending ? (
                    <Clock className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  ) : isCorrect ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <XCircle
                      className={`h-4 w-4 ${isPartial ? 'text-[#FFD700]' : 'text-red-300'}`}
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    Question {idx + 1} · {q.chapter}
                  </span>
                </div>
                <div className="text-xs font-bold tabular-nums text-[#FFD700]">
                  {isPending
                    ? `En attente (/${q.points} pts)`
                    : `${ans?.pointsEarned ?? 0} / ${q.points} pts`}
                </div>
              </div>

              <div className="text-sm text-white">
                <MarkdownRenderer content={q.prompt} />
              </div>

              {q.tableMarkdown && (
                <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-3">
                  <MarkdownRenderer content={q.tableMarkdown} />
                </div>
              )}

              <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-3 text-xs">
                <div className="text-[11px] font-semibold text-[#9FB3D1]">Ta réponse</div>
                <div className="mt-1 whitespace-pre-wrap text-white">{studentDisplay}</div>
              </div>

              {ans?.feedback && (
                <div className="rounded-xl border border-white/[0.08] bg-[#081C3F] p-3 text-xs text-[#E2EAF6]">
                  <span className="font-semibold text-[#FFD700]">Commentaire : </span>
                  {ans.feedback}
                  {ans.manualGraderName && (
                    <span className="block mt-1 text-[11px] text-[#9FB3D1]">
                      Corrigé manuellement par {ans.manualGraderName}
                    </span>
                  )}
                </div>
              )}

              {!answersHiddenUntilClose && (q.expectedAnswer || q.explanation) && (
                <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/5 p-3 text-xs space-y-1.5">
                  {q.expectedAnswer && (
                    <div>
                      <span className="font-semibold text-emerald-300">Réponse attendue : </span>
                      <span className="text-white">{q.expectedAnswer}</span>
                    </div>
                  )}
                  {q.explanation && (
                    <div className="text-[#C3D1E6]">
                      <span className="font-semibold text-[#FFD700]">Explication : </span>
                      {q.explanation}
                    </div>
                  )}
                </div>
              )}

              {q.sources.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {q.sources.map((src) => (
                    <SourceCitationCard key={`${q.id}-${src.knowledgeId}`} source={src} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
