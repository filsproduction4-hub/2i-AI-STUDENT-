import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  History,
  XCircle,
} from 'lucide-react';
import { learningClient } from '../../services/learningClient';
import type { AnswerVerdict, StudentHistoryData, TeacherUser } from '../../types';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { SourceCitationCard } from './SourceCitationCard';

interface StudentHistoryViewProps {
  currentUser: TeacherUser | null;
  refreshToken: number;
  onRequireAuth: () => void;
  onJumpToRevision: (knowledgeId: string) => void;
}

type HistoryFilter = 'all' | 'quizzes' | 'attempts' | 'errors' | 'revisions';

const VERDICT_LABEL: Record<AnswerVerdict, { text: string; cls: string }> = {
  correct: { text: 'Correcte', cls: 'text-emerald-300' },
  partial: { text: 'Partielle', cls: 'text-amber-300' },
  incorrect: { text: 'Incorrecte', cls: 'text-red-300' },
  unverifiable: { text: 'Non vérifiable', cls: 'text-sky-300' },
};

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function StudentHistoryView({
  currentUser,
  refreshToken,
  onRequireAuth,
  onJumpToRevision,
}: StudentHistoryViewProps) {
  const [history, setHistory] = useState<StudentHistoryData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<HistoryFilter>('all');

  useEffect(() => {
    if (!currentUser) {
      setHistory(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    learningClient
      .getHistory()
      .then((res) => {
        if (active) setHistory(res.history);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Impossible de charger l'historique.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [currentUser, refreshToken]);

  const counts = useMemo(
    () => ({
      quizzes: history?.quizzes.length ?? 0,
      attempts: history?.attempts.length ?? 0,
      errors: history?.errors.length ?? 0,
      revisions: history?.revisions.length ?? 0,
    }),
    [history],
  );

  if (!currentUser) {
    return (
      <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348]/80 p-6 text-center">
        <History className="mx-auto mb-3 h-8 w-8 text-[#FFD700]" aria-hidden="true" />
        <h2 className="text-base font-semibold text-white">
          Connecte-toi pour consulter ton historique personnel
        </h2>
        <p className="mt-1.5 text-xs text-[#9FB3D1]">
          Retrouve ici toutes tes interrogations, exercices corrigés, erreurs à revoir et révisions effectuées.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-4 rounded-xl bg-[#FFD700] px-4 py-2 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D]"
        >
          Me connecter / Créer un compte
        </button>
      </div>
    );
  }

  if (loading && !history) {
    return (
      <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348]/70 p-6 text-center text-xs text-[#9FB3D1]">
        Chargement de ton historique...
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-red-400/30 bg-red-500/10 p-4 text-xs text-red-200">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{error}</span>
      </div>
    );
  }

  if (!history) return null;

  const isEmpty =
    counts.quizzes === 0 &&
    counts.attempts === 0 &&
    counts.errors === 0 &&
    counts.revisions === 0;

  return (
    <div className="space-y-4">
      {/* Filter tabs */}
      <div className="scrollbar-navy flex gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: 'all', label: 'Tout voir' },
            { id: 'quizzes', label: `Interrogations (${counts.quizzes})` },
            { id: 'attempts', label: `Exercices corrigés (${counts.attempts})` },
            { id: 'errors', label: `Erreurs à revoir (${counts.errors})` },
            { id: 'revisions', label: `Dernières révisions (${counts.revisions})` },
          ] as Array<{ id: HistoryFilter; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`shrink-0 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
              filter === tab.id
                ? 'border-[#FFD700] bg-[#FFD700]/15 text-[#FFD700]'
                : 'border-white/[0.1] bg-[#0B2348]/70 text-[#C3D1E6] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isEmpty && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/70 p-6 text-center text-xs text-[#9FB3D1]">
          Ton historique est encore vide. Commence par réviser une notion ou réaliser un exercice.
        </div>
      )}

      {/* Quizzes */}
      {(filter === 'all' || filter === 'quizzes') && history.quizzes.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#FFD700]">
            Interrogations
          </h3>
          {history.quizzes.map((q) => (
            <div
              key={q.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0B2348]/80 px-4 py-3 text-xs"
            >
              <div>
                <div className="font-semibold text-white">
                  {q.domainName} · {q.chapter}
                  {q.difficulty ? ` · ${q.difficulty}` : ''}
                </div>
                <div className="mt-0.5 text-[11px] text-[#9FB3D1]">
                  {formatDateTime(q.createdAt)} · {q.answeredCount}/{q.totalQuestions}{' '}
                  répondues · {q.status === 'completed' ? 'Terminée' : 'En cours'}
                </div>
              </div>
              <div className="flex items-center gap-3 font-semibold tabular-nums">
                <span className="text-emerald-300">{q.correctCount} correcte(s)</span>
                <span className="text-amber-300">{q.partialCount} partielle(s)</span>
                <span className="text-red-300">{q.incorrectCount} erreur(s)</span>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Errors to review */}
      {(filter === 'errors' || (filter === 'all' && history.errors.length > 0)) &&
        history.errors.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-300">
              Erreurs à revoir
            </h3>
            {history.errors.map((errItem) => (
              <article
                key={`err-${errItem.id}`}
                className="space-y-2.5 rounded-2xl border border-amber-400/20 bg-[#0B2348]/80 p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-amber-300">
                    {errItem.domainName} · {errItem.chapter}
                  </span>
                  <span className="text-[11px] text-[#9FB3D1]">
                    {formatDateTime(errItem.createdAt)}
                  </span>
                </div>
                <div className="text-sm text-white">
                  <MarkdownRenderer content={errItem.question} />
                </div>
                <div className="rounded-lg bg-[#061735]/80 p-2.5">
                  <span className="font-semibold text-[#9FB3D1]">Ta réponse : </span>
                  <span className="text-[#EDF2FA]">{errItem.studentAnswer}</span>
                </div>
                <div className="rounded-lg bg-[#061735]/80 p-2.5">
                  <span className="font-semibold text-[#FFD700]">Attendu : </span>
                  <span className="text-[#EDF2FA]">{errItem.expectedAnswer}</span>
                </div>
                {errItem.notionToReview && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[#C3D1E6]">
                      Notion à revoir : <strong>{errItem.notionToReview.title}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => onJumpToRevision(errItem.notionToReview!.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#FFD700]/40 px-2.5 py-1 text-[11px] font-semibold text-[#FFD700] hover:bg-[#FFD700]/10"
                    >
                      <BookOpen className="h-3 w-3" aria-hidden="true" />
                      <span>Réviser cette notion</span>
                    </button>
                  </div>
                )}
              </article>
            ))}
          </section>
        )}

      {/* Corrected Exercises */}
      {(filter === 'all' || filter === 'attempts') && history.attempts.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#FFD700]">
            Exercices et questions corrigés
          </h3>
          {history.attempts.map((att) => {
            const v = VERDICT_LABEL[att.verdict];
            return (
              <article
                key={att.id}
                className="space-y-2.5 rounded-2xl border border-white/[0.08] bg-[#0B2348]/80 p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">
                    {att.domainName} · {att.chapter}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center gap-1 font-semibold ${v.cls}`}>
                      {att.verdict === 'correct' && <CheckCircle2 className="h-3.5 w-3.5" />}
                      {att.verdict === 'partial' && <AlertTriangle className="h-3.5 w-3.5" />}
                      {att.verdict === 'incorrect' && <XCircle className="h-3.5 w-3.5" />}
                      <span>{v.text}</span>
                    </span>
                    <span className="text-[11px] text-[#9FB3D1]">
                      · {formatDateTime(att.createdAt)}
                    </span>
                  </div>
                </div>

                <div className="text-sm text-[#EDF2FA]">
                  <MarkdownRenderer content={att.question} />
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-lg bg-[#061735]/70 p-2.5">
                    <div className="text-[10px] font-semibold uppercase text-[#9FB3D1]">
                      Ta réponse
                    </div>
                    <div className="mt-0.5 text-[#EDF2FA]">{att.studentAnswer}</div>
                  </div>
                  <div className="rounded-lg bg-[#061735]/70 p-2.5">
                    <div className="text-[10px] font-semibold uppercase text-[#FFD700]">
                      Réponse attendue
                    </div>
                    <div className="mt-0.5 text-[#EDF2FA]">{att.expectedAnswer}</div>
                  </div>
                </div>

                <div className="text-[#C3D1E6]">
                  <MarkdownRenderer content={att.explanation} />
                </div>

                {att.sources.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {att.sources.map((src) => (
                      <SourceCitationCard
                        key={`${att.id}-${src.knowledgeId}`}
                        source={src}
                        onOpenInRevision={onJumpToRevision}
                      />
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}

      {/* Revisions */}
      {(filter === 'all' || filter === 'revisions') && history.revisions.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#FFD700]">
            Dernières révisions
          </h3>
          {history.revisions.map((rev) => (
            <div
              key={rev.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0B2348]/80 px-4 py-3 text-xs"
            >
              <div>
                <div className="font-semibold text-white">
                  {rev.knowledgeTitle} ({rev.knowledgeCode})
                </div>
                <div className="mt-0.5 text-[11px] text-[#9FB3D1]">
                  {rev.domainName} · {rev.chapter} · {formatDateTime(rev.createdAt)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onJumpToRevision(rev.knowledgeId)}
                className="rounded-lg border border-[#FFD700]/40 px-3 py-1.5 text-[11px] font-semibold text-[#FFD700] hover:bg-[#FFD700]/10"
              >
                Revoir
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
