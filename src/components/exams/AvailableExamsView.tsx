import { useMemo, useState } from 'react';
import type { ExamMode, LearningCatalogResponse, StudentExamSummary } from '../../types';
import { ExamCard } from './ExamCardAndInstructions';

interface AvailableExamsViewProps {
  catalog: LearningCatalogResponse;
  exams: StudentExamSummary[];
  onStartAttempt: (exam: StudentExamSummary, accessCode?: string) => Promise<void>;
  onOpenLastAttempt: (attemptId: string) => void;
}

export function AvailableExamsView({
  catalog,
  exams,
  onStartAttempt,
  onOpenLastAttempt,
}: AvailableExamsViewProps) {
  const [modeFilter, setModeFilter] = useState<'all' | ExamMode>('all');
  const [domainFilter, setDomainFilter] = useState<string>('all');

  const filtered = useMemo(() => {
    return exams.filter((e) => {
      if (modeFilter !== 'all' && e.mode !== modeFilter) return false;
      if (domainFilter !== 'all' && e.domainId !== domainFilter) return false;
      return true;
    });
  }, [domainFilter, exams, modeFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4">
        <div className="flex-1 min-w-[180px]">
          <label className="mb-1 block text-[11px] font-medium text-[#9FB3D1]">
            Type d&apos;examen
          </label>
          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as 'all' | ExamMode)}
            className="h-10 w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3 text-xs text-white focus:border-[#FFD700] focus:outline-none"
          >
            <option value="all">Tous les examens</option>
            <option value="official">Examens officiels</option>
            <option value="personal">Examens personnels</option>
          </select>
        </div>

        <div className="flex-1 min-w-[180px]">
          <label className="mb-1 block text-[11px] font-medium text-[#9FB3D1]">
            Domaine d&apos;étude
          </label>
          <select
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            className="h-10 w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3 text-xs text-white focus:border-[#FFD700] focus:outline-none"
          >
            <option value="all">Tous les domaines actifs</option>
            {catalog.domains.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/50 p-6 text-center text-xs text-[#9FB3D1]">
          Aucun examen disponible pour ces filtres.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((exam) => (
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
