import { useMemo, useState, type FormEvent } from 'react';
import { PlusCircle, Sparkles } from 'lucide-react';
import { examClient } from '../../services/examClient';
import type {
  ExamQuestionType,
  LearningCatalogResponse,
  StudentExamSummary,
  TeacherUser,
} from '../../types';
import { ExamCard } from './ExamCardAndInstructions';

interface PersonalExamsViewProps {
  catalog: LearningCatalogResponse;
  exams: StudentExamSummary[];
  currentUser: TeacherUser | null;
  onRequireAuth: () => void;
  onExamCreated: () => void;
  onStartAttempt: (exam: StudentExamSummary, accessCode?: string) => Promise<void>;
  onOpenLastAttempt: (attemptId: string) => void;
}

const QUESTION_TYPE_OPTIONS: Array<{ id: ExamQuestionType; label: string }> = [
  { id: 'qcm_single', label: 'QCM (réponse unique)' },
  { id: 'qcm_multi', label: 'QCM (réponses multiples)' },
  { id: 'short_answer', label: 'Réponses courtes' },
  { id: 'calculation', label: 'Exercices de calcul' },
  { id: 'open', label: 'Questions ouvertes' },
  { id: 'case_study', label: 'Études de cas' },
];

export function PersonalExamsView({
  catalog,
  exams,
  currentUser,
  onRequireAuth,
  onExamCreated,
  onStartAttempt,
  onOpenLastAttempt,
}: PersonalExamsViewProps) {
  const availableDomains = useMemo(
    () => catalog.domains.filter((d) => d.publishedCount > 0),
    [catalog.domains],
  );

  const [domainId, setDomainId] = useState<string>(() => availableDomains[0]?.id ?? '');
  const activeDomain = useMemo(
    () => availableDomains.find((d) => d.id === domainId) ?? availableDomains[0] ?? null,
    [availableDomains, domainId],
  );

  const [selectedChapters, setSelectedChapters] = useState<string[]>([]);
  const [questionCount, setQuestionCount] = useState<number>(5);
  const [timed, setTimed] = useState<boolean>(true);
  const [durationMinutes, setDurationMinutes] = useState<number>(15);
  const [selectedTypes, setSelectedTypes] = useState<ExamQuestionType[]>([
    'qcm_single',
    'short_answer',
    'calculation',
    'open',
  ]);
  const [customTitle, setCustomTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const publishedChapters = useMemo(
    () => (activeDomain?.chapters ?? []).filter((c) => c.itemsCount > 0),
    [activeDomain],
  );

  const toggleChapter = (chapterName: string) => {
    setSelectedChapters((prev) =>
      prev.includes(chapterName)
        ? prev.filter((c) => c !== chapterName)
        : [...prev, chapterName],
    );
  };

  const toggleType = (qType: ExamQuestionType) => {
    setSelectedTypes((prev) => {
      if (prev.includes(qType)) {
        return prev.length > 1 ? prev.filter((t) => t !== qType) : prev;
      }
      return [...prev, qType];
    });
  };

  const handleCreatePersonalExam = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!activeDomain) return;

    setErrorMsg(null);
    setCreating(true);
    try {
      const res = await examClient.createPersonalExam({
        domainId: activeDomain.id,
        chapters: selectedChapters,
        questionCount,
        questionTypes: selectedTypes,
        durationMinutes: timed ? durationMinutes : null,
        title: customTitle.trim() || undefined,
      });
      setCustomTitle('');
      onExamCreated();
      await onStartAttempt(res.exam);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Impossible de préparer cet examen personnel.',
      );
    } finally {
      setCreating(false);
    }
  };

  const personalExams = useMemo(
    () => exams.filter((e) => e.mode === 'personal'),
    [exams],
  );

  return (
    <div className="space-y-5">
      {/* Personal Exam Builder */}
      <form
        onSubmit={(e) => void handleCreatePersonalExam(e)}
        className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFD700]/15 text-[#FFD700]">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">
              Créer un examen blanc personnel
            </h2>
            <p className="mt-0.5 text-xs text-[#9FB3D1]">
              Entraînement autonome généré exclusivement à partir des cours validés et publiés, sans intervention d&apos;un enseignant.
            </p>
          </div>
        </div>

        {availableDomains.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-4 text-xs text-[#9FB3D1]">
            Aucun cours publié n&apos;est encore disponible pour générer un examen personnel.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#C3D1E6]">
                  Domaine d&apos;étude
                </label>
                <select
                  value={activeDomain?.id ?? ''}
                  onChange={(e) => {
                    setDomainId(e.target.value);
                    setSelectedChapters([]);
                  }}
                  className="h-11 w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3.5 text-xs text-white focus:border-[#FFD700] focus:outline-none"
                >
                  {availableDomains.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.publishedCount} notions publiées)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#C3D1E6]">
                  Titre personnalisé (optionnel)
                </label>
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="Ex. : Révision Ratios Bancaires"
                  className="h-11 w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3.5 text-xs text-white placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none"
                />
              </div>
            </div>

            {/* Multi-chapter selector */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-medium text-[#C3D1E6]">
                  Chapitres ciblés (laisse vide pour inclure tous les chapitres publiés)
                </span>
                {selectedChapters.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedChapters([])}
                    className="text-[11px] text-[#FFD700] hover:underline"
                  >
                    Tout inclure
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {publishedChapters.map((ch) => {
                  const selected = selectedChapters.includes(ch.chapter);
                  return (
                    <button
                      key={ch.chapter}
                      type="button"
                      onClick={() => toggleChapter(ch.chapter)}
                      className={`min-h-[36px] rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                        selected
                          ? 'border-[#FFD700] bg-[#FFD700]/15 text-[#FFD700]'
                          : 'border-white/[0.1] bg-[#061735] text-[#C3D1E6] hover:border-white/25'
                      }`}
                    >
                      {ch.chapter} ({ch.itemsCount})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Question types */}
            <div>
              <div className="mb-1.5 text-xs font-medium text-[#C3D1E6]">
                Formats de questions souhaités
              </div>
              <div className="flex flex-wrap gap-2">
                {QUESTION_TYPE_OPTIONS.map((opt) => {
                  const checked = selectedTypes.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleType(opt.id)}
                      className={`min-h-[36px] rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                        checked
                          ? 'border-[#FFD700] bg-[#FFD700]/15 text-[#FFD700]'
                          : 'border-white/[0.1] bg-[#061735] text-[#C3D1E6] hover:border-white/25'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Count & Timer configuration */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#C3D1E6]">
                  Nombre de questions
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Math.max(1, Math.min(20, Number(e.target.value) || 5)))}
                  className="h-11 w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3.5 text-xs text-white tabular-nums focus:border-[#FFD700] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#C3D1E6]">
                  Mode temporel
                </label>
                <select
                  value={timed ? 'timed' : 'untimed'}
                  onChange={(e) => setTimed(e.target.value === 'timed')}
                  className="h-11 w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3.5 text-xs text-white focus:border-[#FFD700] focus:outline-none"
                >
                  <option value="timed">Chronométré</option>
                  <option value="untimed">Libre (sans chronomètre)</option>
                </select>
              </div>

              {timed && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#C3D1E6]">
                    Durée (minutes)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={durationMinutes}
                    onChange={(e) =>
                      setDurationMinutes(Math.max(1, Math.min(240, Number(e.target.value) || 15)))
                    }
                    className="h-11 w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3.5 text-xs text-white tabular-nums focus:border-[#FFD700] focus:outline-none"
                  />
                </div>
              )}
            </div>

            {errorMsg && (
              <p className="text-xs text-red-300" role="alert">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={creating}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#FFD700] px-5 text-xs font-bold text-[#061735] transition-colors hover:bg-[#FFE44D] disabled:opacity-50"
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>
                {creating
                  ? 'Préparation de l’examen...'
                  : currentUser
                    ? 'Générer et démarrer cet examen blanc'
                    : 'Se connecter pour démarrer'}
              </span>
            </button>
          </>
        )}
      </form>

      {/* Existing Personal Exams */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-white">
          Examens personnels disponibles ({personalExams.length})
        </h3>
        {personalExams.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/50 p-6 text-center text-xs text-[#9FB3D1]">
            Crée ton premier examen blanc ci-dessus pour t&apos;entraîner sur les chapitres de ton choix.
          </div>
        ) : (
          <div className="space-y-3">
            {personalExams.map((exam) => (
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
    </div>
  );
}
