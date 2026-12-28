import { useEffect, useState } from 'react';
import { Eye, History } from 'lucide-react';
import { examClient } from '../../services/examClient';
import type { StudentExamHistoryEntry, TeacherUser } from '../../types';

interface ExamHistoryViewProps {
  currentUser: TeacherUser | null;
  refreshToken: number;
  onRequireAuth: () => void;
  onInspectAttempt: (attemptId: string) => void;
}

export function ExamHistoryView({
  currentUser,
  refreshToken,
  onRequireAuth,
  onInspectAttempt,
}: ExamHistoryViewProps) {
  const [history, setHistory] = useState<StudentExamHistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!currentUser) {
      setHistory([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    examClient
      .getStudentHistory()
      .then((res) => {
        if (!cancelled) setHistory(res.history);
      })
      .catch(() => {
        if (!cancelled) setHistory([]);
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
          Connecte-toi pour consulter ton historique d&apos;examens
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

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2.5 text-sm font-bold text-white">
        <History className="h-4.5 w-4.5 text-[#FFD700]" aria-hidden="true" />
        <span>Historique complet des examens ({history.length})</span>
      </div>

      {loading && history.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-6 text-center text-xs text-[#9FB3D1]">
          Chargement de l&apos;historique...
        </div>
      ) : history.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/50 p-6 text-center text-xs text-[#9FB3D1]">
          Aucune participation enregistrée pour le moment.
        </div>
      ) : (
        <div className="space-y-2.5">
          {history.map((entry) => (
            <div
              key={entry.attemptId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 text-xs"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span className="uppercase text-[#FFD700]">
                    {entry.mode === 'official' ? 'Officiel' : 'Personnel'}
                  </span>
                  <span className="text-white/30">·</span>
                  <span className="text-[#C3D1E6]">{entry.domainName}</span>
                  <span className="text-white/30">·</span>
                  <span className="text-[#9FB3D1]">Tentative #{entry.attemptNumber}</span>
                </div>
                <div className="truncate text-sm font-bold text-white">{entry.examTitle}</div>
                <div className="text-[11px] text-[#9FB3D1]">
                  Démarré le {new Date(entry.startedAt).toLocaleString('fr-FR')}
                  {entry.submittedAt && ` · Soumis le ${new Date(entry.submittedAt).toLocaleString('fr-FR')}`}
                  {entry.autoSubmitted && ' · Clôture auto (temps)'}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-right tabular-nums">
                  {entry.status === 'in_progress' ? (
                    <span className="font-semibold text-[#FFD700]">En cours</span>
                  ) : (
                    <>
                      <div className="text-sm font-extrabold text-white">
                        {entry.scoreEarned}/{entry.scoreMax}
                      </div>
                      <div className="text-[11px] text-[#9FB3D1]">
                        {entry.percentage}%
                        {entry.pendingManualCount > 0 ? ' (attente prof)' : ''}
                      </div>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onInspectAttempt(entry.attemptId)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.14] px-3 text-xs font-medium text-white hover:border-[#FFD700]/40"
                >
                  <Eye className="h-3.5 w-3.5 text-[#FFD700]" aria-hidden="true" />
                  <span>{entry.status === 'in_progress' ? 'Reprendre' : 'Consulter'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
