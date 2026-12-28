import { useMemo } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { StudentExamSummary } from '../../types';
import { ExamCard } from './ExamCardAndInstructions';

interface OfficialExamsViewProps {
  exams: StudentExamSummary[];
  onStartAttempt: (exam: StudentExamSummary, accessCode?: string) => Promise<void>;
  onOpenLastAttempt: (attemptId: string) => void;
}

export function OfficialExamsView({
  exams,
  onStartAttempt,
  onOpenLastAttempt,
}: OfficialExamsViewProps) {
  const officialExams = useMemo(
    () => exams.filter((e) => e.mode === 'official'),
    [exams],
  );

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFD700]/15 text-[#FFD700]">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="text-xs">
          <h2 className="text-sm font-bold text-white">Évaluations officielles</h2>
          <p className="mt-0.5 text-[#9FB3D1]">
            Examens organisés, planifiés et corrigés par tes enseignants. Le chronomètre et la date de clôture sont contrôlés côté serveur.
          </p>
        </div>
      </div>

      {officialExams.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/50 p-6 text-center text-xs text-[#9FB3D1]">
          Aucun examen officiel n&apos;est encore publié ou programmé pour le moment.
        </div>
      ) : (
        <div className="space-y-3">
          {officialExams.map((exam) => (
            <ExamCard
              key={exam.id}
              exam={exam}
              onStartAttempt={onStartAttempt}
              onOpenLastAttempt={onOpenLastAttempt}
            />
          ))}
        </div>
      )}
    </div>
  );
}
