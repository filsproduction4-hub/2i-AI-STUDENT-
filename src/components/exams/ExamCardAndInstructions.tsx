import { useState, type FormEvent } from 'react';
import { Award, Clock, FileCheck2, KeyRound, Play, RotateCcw, Trophy } from 'lucide-react';
import type { ExamLeaderboardEntry, StudentExamSummary } from '../../types';
import { examClient } from '../../services/examClient';

interface ExamCardProps {
  exam: StudentExamSummary;
  onStartAttempt: (exam: StudentExamSummary, accessCode?: string) => Promise<void>;
  onOpenLastAttempt?: (attemptId: string) => void;
}

export function ExamCard({ exam, onStartAttempt, onOpenLastAttempt }: ExamCardProps) {
  const [showInstructions, setShowInstructions] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboard, setLeaderboard] = useState<ExamLeaderboardEntry[] | null>(null);
  const [lbLoading, setLbLoading] = useState(false);

  const handleLaunch = async (e?: FormEvent) => {
    e?.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      await onStartAttempt(exam, exam.hasAccessCode ? accessCode.trim() : undefined);
      setShowInstructions(false);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Impossible de démarrer cet examen.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenLeaderboard = async () => {
    setLeaderboardOpen(true);
    setLbLoading(true);
    try {
      const res = await examClient.getLeaderboard(exam.id);
      setLeaderboard(res.leaderboard);
    } catch {
      setLeaderboard([]);
    } finally {
      setLbLoading(false);
    }
  };

  const statusText =
    exam.effectiveStatus === 'open'
      ? 'Ouvert'
      : exam.effectiveStatus === 'upcoming'
        ? 'Programmé'
        : exam.effectiveStatus === 'closed'
          ? 'Clôturé'
          : 'Brouillon';

  const statusCls =
    exam.effectiveStatus === 'open'
      ? 'text-emerald-300'
      : exam.effectiveStatus === 'upcoming'
        ? 'text-[#FFD700]'
        : 'text-[#9FB3D1]';

  return (
    <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348]/90 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="uppercase tracking-wider text-[#FFD700]">
              {exam.mode === 'official' ? 'Examen officiel' : 'Examen personnel'}
            </span>
            <span className="text-white/30">·</span>
            <span className="text-[#C3D1E6]">{exam.domainName}</span>
            <span className="text-white/30">·</span>
            <span className={statusCls}>{statusText}</span>
            {exam.className && (
              <>
                <span className="text-white/30">·</span>
                <span className="text-[#FFD700]">
                  {exam.className}
                  {exam.groupName ? ` (${exam.groupName})` : ''}
                </span>
              </>
            )}
          </div>
          <h3 className="mt-1 text-base font-bold text-white">{exam.title}</h3>
          {exam.description && (
            <p className="mt-1 text-xs leading-relaxed text-[#C3D1E6]">{exam.description}</p>
          )}
        </div>

        <div className="shrink-0 text-right text-xs">
          <div className="font-bold text-[#FFD700] tabular-nums">{exam.totalPoints} pts</div>
          <div className="text-[11px] text-[#9FB3D1] tabular-nums">
            {exam.questionCount} question{exam.questionCount > 1 ? 's' : ''}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#9FB3D1]">
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3.5 w-3.5 text-[#FFD700]" aria-hidden="true" />
          {exam.durationMinutes ? `${exam.durationMinutes} min` : 'Non chronométré'}
        </span>
        <span>
          Chapitres : {exam.chapters.length > 0 ? exam.chapters.join(', ') : 'Tous'}
        </span>
        <span className="tabular-nums">
          Tentatives : {exam.myAttemptsCount} / {exam.maxAttempts}
        </span>
        {exam.hasAccessCode && (
          <span className="inline-flex items-center gap-1 text-[#FFD700]">
            <KeyRound className="h-3 w-3" aria-hidden="true" />
            Code requis
          </span>
        )}
        {exam.myBestPercentage !== null && (
          <span className="inline-flex items-center gap-1 text-emerald-300 tabular-nums">
            <Award className="h-3.5 w-3.5" aria-hidden="true" />
            Meilleur : {exam.myBestPercentage}%
          </span>
        )}
      </div>

      {exam.startAt || exam.endAt ? (
        <div className="text-[11px] text-[#9FB3D1]">
          {exam.startAt && `Début : ${new Date(exam.startAt).toLocaleString('fr-FR')}`}
          {exam.startAt && exam.endAt && ' · '}
          {exam.endAt && `Fin : ${new Date(exam.endAt).toLocaleString('fr-FR')}`}
        </div>
      ) : null}

      {exam.availabilityReason && !exam.myInProgressAttemptId && (
        <p className="text-xs text-amber-200">{exam.availabilityReason}</p>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {exam.myInProgressAttemptId ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleLaunch()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#FFD700] px-4 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{busy ? 'Reprise...' : 'Reprendre la session en cours'}</span>
          </button>
        ) : exam.canStart ? (
          <button
            type="button"
            onClick={() => setShowInstructions((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#FFD700] px-4 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showInstructions ? 'Masquer les consignes' : 'Consignes et démarrer'}</span>
          </button>
        ) : null}

        {exam.myLastAttemptId && onOpenLastAttempt && (
          <button
            type="button"
            onClick={() => onOpenLastAttempt(exam.myLastAttemptId!)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.14] px-3.5 text-xs font-medium text-white hover:border-[#FFD700]/40"
          >
            <FileCheck2 className="h-3.5 w-3.5 text-[#FFD700]" aria-hidden="true" />
            <span>Voir mon dernier résultat</span>
          </button>
        )}

        {exam.leaderboardEnabled && (
          <button
            type="button"
            onClick={() => void handleOpenLeaderboard()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.14] px-3.5 text-xs font-medium text-[#C3D1E6] hover:text-white"
          >
            <Trophy className="h-3.5 w-3.5 text-[#FFD700]" aria-hidden="true" />
            <span>Classement</span>
          </button>
        )}
      </div>

      {/* Instructions Pre-Start Panel */}
      {showInstructions && (
        <form
          onSubmit={(e) => void handleLaunch(e)}
          className="mt-2 rounded-xl border border-[#FFD700]/30 bg-[#061735] p-4 space-y-3"
        >
          <div className="text-xs font-semibold text-[#FFD700]">
            Consignes avant de commencer
          </div>
          <p className="text-xs leading-relaxed text-[#E2EAF6]">
            {exam.instructions ||
              'Lis attentivement chaque énoncé. Tes réponses sont enregistrées automatiquement pendant toute la durée de l’épreuve.'}
          </p>
          {exam.hideExpectedAnswersUntilClose && exam.mode === 'official' && (
            <p className="text-[11px] text-[#9FB3D1]">
              Confidentialité active : les réponses attendues restent masquées jusqu&apos;à la clôture officielle de l&apos;examen.
            </p>
          )}
          {exam.hasAccessCode && (
            <div className="space-y-1">
              <label className="block text-xs font-medium text-white">
                Code d&apos;accès de la classe / du groupe
              </label>
              <input
                type="text"
                required
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                placeholder="Saisis le code fourni par l’enseignant..."
                className="h-10 w-full max-w-xs rounded-lg border border-white/[0.14] bg-[#081C3F] px-3 text-xs text-white focus:border-[#FFD700] focus:outline-none"
              />
            </div>
          )}
          {err && (
            <p className="text-xs text-red-300" role="alert">
              {err}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#FFD700] px-4 text-xs font-bold text-[#061735] hover:bg-[#FFE44D] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{busy ? 'Ouverture...' : 'Commencer maintenant'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowInstructions(false)}
              className="min-h-[40px] rounded-xl border border-white/[0.12] px-3 text-xs text-[#C3D1E6]"
            >
              Annuler
            </button>
          </div>
        </form>
      )}

      {/* Optional Privacy-Respecting Leaderboard Drawer */}
      {leaderboardOpen && (
        <div className="rounded-xl border border-white/[0.1] bg-[#061735] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#FFD700]">
              Classement officiel (affichage respectueux de la confidentialité)
            </span>
            <button
              type="button"
              onClick={() => setLeaderboardOpen(false)}
              className="text-xs text-[#9FB3D1] hover:text-white"
            >
              Fermer
            </button>
          </div>
          {lbLoading ? (
            <p className="text-xs text-[#9FB3D1]">Chargement du classement...</p>
          ) : !leaderboard || leaderboard.length === 0 ? (
            <p className="text-xs text-[#9FB3D1]">Aucune copie notée pour le moment.</p>
          ) : (
            <div className="space-y-1.5">
              {leaderboard.map((row) => (
                <div
                  key={`${row.rank}-${row.displayName}`}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                    row.isCurrentStudent
                      ? 'border-[#FFD700]/45 bg-[#FFD700]/10 text-white'
                      : 'border-white/[0.06] bg-[#081C3F] text-[#C3D1E6]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 font-bold text-[#FFD700] tabular-nums">#{row.rank}</span>
                    <span className="font-medium">{row.displayName}</span>
                  </div>
                  <div className="font-semibold tabular-nums text-white">
                    {row.scoreEarned}/{row.scoreMax} ({row.percentage}%)
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
