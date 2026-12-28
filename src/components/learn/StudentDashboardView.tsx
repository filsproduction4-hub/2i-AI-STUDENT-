import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BookCheck,
  CheckCircle2,
  Compass,
  TrendingUp,
} from 'lucide-react';
import { learningClient } from '../../services/learningClient';
import type { LearningDashboardStats, TeacherUser } from '../../types';

interface StudentDashboardViewProps {
  currentUser: TeacherUser | null;
  refreshToken: number;
  onRequireAuth: () => void;
}

export function StudentDashboardView({
  currentUser,
  refreshToken,
  onRequireAuth,
}: StudentDashboardViewProps) {
  const [stats, setStats] = useState<LearningDashboardStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUser) {
      setStats(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    learningClient
      .getDashboard()
      .then((res) => {
        if (active) setStats(res.dashboard);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Impossible de charger tes résultats.',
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

  if (!currentUser) {
    return (
      <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348]/80 p-6 text-center">
        <BarChart3 className="mx-auto mb-3 h-8 w-8 text-[#FFD700]" aria-hidden="true" />
        <h2 className="text-base font-semibold text-white">
          Connecte-toi pour consulter tes résultats personnels
        </h2>
        <p className="mt-1.5 text-xs text-[#9FB3D1]">
          Tes statistiques réelles (révisions, exercices, taux de réussite, chapitres maîtrisés) sont strictement privées et rattachées à ton compte.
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

  if (loading && !stats) {
    return (
      <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348]/70 p-6 text-center text-xs text-[#9FB3D1]">
        Chargement de tes résultats...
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

  if (!stats) return null;

  return (
    <div className="space-y-5">
      {/* KPI Grid */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/80 p-4">
          <div className="flex items-center justify-between text-xs text-[#9FB3D1]">
            <span>Révisions effectuées</span>
            <BookCheck className="h-4 w-4 text-[#FFD700]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white tabular-nums">
            {stats.revisionsCount}
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/80 p-4">
          <div className="flex items-center justify-between text-xs text-[#9FB3D1]">
            <span>Exercices traités</span>
            <Compass className="h-4 w-4 text-[#FFD700]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white tabular-nums">
            {stats.exercisesCount}
          </div>
          <div className="mt-1 text-[11px] text-[#9FB3D1]">
            {stats.completedQuizzesCount} interrogation(s) terminée(s)
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/80 p-4">
          <div className="flex items-center justify-between text-xs text-[#9FB3D1]">
            <span>Bonnes / Erreurs</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 text-2xl font-bold tabular-nums">
            <span className="text-emerald-300">{stats.correctCount}</span>
            <span className="text-sm text-[#9FB3D1]">/</span>
            <span className="text-red-300">{stats.incorrectCount}</span>
          </div>
          <div className="mt-1 text-[11px] text-[#9FB3D1]">
            {stats.partialCount} partielle(s)
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/80 p-4">
          <div className="flex items-center justify-between text-xs text-[#9FB3D1]">
            <span>Taux de réussite</span>
            <TrendingUp className="h-4 w-4 text-[#FFD700]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#FFD700] tabular-nums">
            {stats.exercisesCount > 0 ? `${stats.successRate}%` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-[#9FB3D1]">
            Calculé sur les évaluations réelles
          </div>
        </div>
      </section>

      {/* Mastered & To Review Chapters */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/80 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-emerald-300">
            Chapitres maîtrisés
          </h3>
          {stats.masteredChapters.length === 0 ? (
            <p className="mt-3 text-xs text-[#9FB3D1]">
              Aucun chapitre validé à 75%+ pour le moment. Continue les exercices pour voir tes points forts apparaître ici.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {stats.masteredChapters.map((ch) => (
                <li
                  key={`${ch.domainId}-${ch.chapter}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#061735]/70 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-white">{ch.chapter}</div>
                    <div className="text-[11px] text-[#9FB3D1]">
                      {ch.domainName} · {ch.correct}/{ch.total} correcte(s)
                    </div>
                  </div>
                  <span className="shrink-0 font-bold text-emerald-300 tabular-nums">
                    {ch.successRate ?? 0}%
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/80 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-300">
            Chapitres à revoir
          </h3>
          {stats.chaptersToReview.length === 0 ? (
            <p className="mt-3 text-xs text-[#9FB3D1]">
              Aucun chapitre en difficulté détecté pour l&apos;instant.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {stats.chaptersToReview.map((ch) => (
                <li
                  key={`${ch.domainId}-${ch.chapter}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#061735]/70 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-white">{ch.chapter}</div>
                    <div className="text-[11px] text-[#9FB3D1]">
                      {ch.domainName} · {ch.incorrect} erreur(s) · {ch.partial} partielle(s)
                    </div>
                  </div>
                  <span className="shrink-0 font-bold text-amber-300 tabular-nums">
                    {ch.successRate !== null ? `${ch.successRate}%` : 'À réviser'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Evolution Timeline */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/80 p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[#FFD700]">
          Évolution dans le temps
        </h3>
        {stats.timeline.length === 0 ? (
          <p className="mt-3 text-xs text-[#9FB3D1]">
            Aucune activité enregistrée pour le moment. Réalise une révision ou un exercice pour démarrer ton suivi chronologique.
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {stats.timeline.map((day) => {
              const rate = day.successRate ?? 0;
              return (
                <div
                  key={day.date}
                  className="rounded-xl border border-white/[0.06] bg-[#061735]/70 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-white">{day.label}</span>
                    <span className="text-[11px] text-[#9FB3D1] tabular-nums">
                      {day.revisions} révision(s) · {day.total} exercice(s) ·{' '}
                      {day.total > 0 ? `${rate}% réussite` : 'Révision uniquement'}
                    </span>
                  </div>
                  {day.total > 0 && (
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#0B2348]">
                      <div
                        className="h-full bg-[#FFD700]"
                        style={{ width: `${Math.max(4, rate)}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
