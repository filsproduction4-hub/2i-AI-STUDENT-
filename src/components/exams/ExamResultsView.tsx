import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Eye, Lock } from 'lucide-react';
import { examClient } from '../../services/examClient';
import type { StudentExamResultsResponse, TeacherUser } from '../../types';

interface ExamResultsViewProps {
  currentUser: TeacherUser | null;
  refreshToken: number;
  onRequireAuth: () => void;
  onInspectAttempt: (attemptId: string) => void;
}

export function ExamResultsView({
  currentUser,
  refreshToken,
  onRequireAuth,
  onInspectAttempt,
}: ExamResultsViewProps) {
  const [data, setData] = useState<StudentExamResultsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUser) {
      setData(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    examClient
      .getStudentResults()
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Erreur de chargement des résultats.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentUser, refreshToken]);

  if (!currentUser) {
    return (
      <div className="rounded-2xl border border-[#FFD700]/25 bg-[#0B2348] p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-white">
          Connecte-toi pour consulter tes résultats d&apos;examens confidentiels
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="min-h-[42px] rounded-xl bg-[#FFD700] px-5 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
        >
          Connexion / Création de compte
        </button>
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-6 text-center text-xs text-[#9FB3D1]">
        Calcul de tes résultats d&apos;examens...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-400/35 bg-red-500/10 p-5 text-xs text-red-200">
        {error}
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-5">
      {/* KPI Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4">
          <div className="text-[11px] text-[#9FB3D1]">Examens terminés</div>
          <div className="mt-1 text-2xl font-extrabold text-white tabular-nums">
            {data.stats.totalCompleted}
          </div>
          <div className="mt-0.5 text-[11px] text-[#9FB3D1]">
            {data.stats.personalCount} perso · {data.stats.officialCount} officiel
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4">
          <div className="text-[11px] text-[#9FB3D1]">Moyenne générale</div>
          <div className="mt-1 text-2xl font-extrabold text-[#FFD700] tabular-nums">
            {data.stats.averagePercentage}%
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4">
          <div className="text-[11px] text-[#9FB3D1]">Meilleur score</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-300 tabular-nums">
            {data.stats.bestPercentage}%
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4">
          <div className="text-[11px] text-[#9FB3D1]">Corrections en attente</div>
          <div className="mt-1 text-2xl font-extrabold text-amber-300 tabular-nums">
            {data.stats.pendingManualCount}
          </div>
        </div>
      </div>

      {/* Chapters Mastery vs To Review */}
      {(data.masteredChapters.length > 0 || data.chaptersToReview.length > 0) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Chapitres maîtrisés (≥ 70%)</span>
            </div>
            {data.masteredChapters.length === 0 ? (
              <p className="text-xs text-[#9FB3D1]">Aucun chapitre maîtrisé enregistré pour l&apos;instant.</p>
            ) : (
              data.masteredChapters.map((c) => (
                <div
                  key={c.chapter}
                  className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#061735] px-3 py-2 text-xs"
                >
                  <span className="truncate text-white">{c.chapter}</span>
                  <span className="font-bold text-emerald-300 tabular-nums">{c.percentage}%</span>
                </div>
              ))
            )}
          </div>

          <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <Award className="h-4 w-4" aria-hidden="true" />
              <span>Chapitres à réviser (&lt; 70%)</span>
            </div>
            {data.chaptersToReview.length === 0 ? (
              <p className="text-xs text-[#9FB3D1]">Aucun chapitre fragile détecté.</p>
            ) : (
              data.chaptersToReview.map((c) => (
                <div
                  key={c.chapter}
                  className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#061735] px-3 py-2 text-xs"
                >
                  <span className="truncate text-white">{c.chapter}</span>
                  <span className="font-bold text-amber-300 tabular-nums">{c.percentage}%</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Results List */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-white">Copies évaluées</h3>
        {data.results.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/50 p-6 text-center text-xs text-[#9FB3D1]">
            Tu n&apos;as pas encore soumis d&apos;examen.
          </div>
        ) : (
          data.results.map((item) => (
            <div
              key={item.attempt.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4"
            >
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#FFD700]">
                  {item.exam.mode === 'official' ? 'Examen officiel' : 'Examen personnel'} ·{' '}
                  {item.exam.domainName}
                </div>
                <div className="mt-0.5 truncate text-sm font-bold text-white">{item.exam.title}</div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[11px] text-[#9FB3D1]">
                  <span className="tabular-nums">
                    Score : <strong className="text-white">{item.attempt.scoreEarned}/{item.attempt.scoreMax}</strong> ({item.attempt.percentage}%)
                  </span>
                  {item.attempt.pendingManualCount > 0 && (
                    <span className="text-amber-300">
                      {item.attempt.pendingManualCount} question(s) en attente de correction
                    </span>
                  )}
                  {item.answersHiddenUntilClose && (
                    <span className="inline-flex items-center gap-1 text-[#FFD700]">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      Corrigé masqué jusqu&apos;à clôture
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onInspectAttempt(item.attempt.id)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FFD700] px-4 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Voir le détail</span>
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
