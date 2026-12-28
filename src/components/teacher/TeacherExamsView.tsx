import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Lock,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { classClient } from '../../services/classClient';
import { examClient } from '../../services/examClient';
import { learningClient } from '../../services/learningClient';
import type {
  ExamAttemptRecord,
  ExamMode,
  ExamQuestion,
  ExamQuestionType,
  ExamVisibilityScope,
  LearningCatalogResponse,
  StudentInClassSummary,
  TeacherClassSummary,
  TeacherDomain,
  TeacherExamRecord,
  TeacherExamSubmissionStats,
  TeacherUser,
} from '../../types';
import { MarkdownRenderer } from '../MarkdownRenderer';

interface TeacherExamsViewProps {
  user: TeacherUser;
  domains: TeacherDomain[];
  onNotice: (msg: string) => void;
}

const QUESTION_TYPES: Array<{ id: ExamQuestionType; label: string }> = [
  { id: 'qcm_single', label: 'QCM (réponse unique)' },
  { id: 'qcm_multi', label: 'QCM (réponses multiples)' },
  { id: 'short_answer', label: 'Réponse courte' },
  { id: 'calculation', label: 'Exercice de calcul' },
  { id: 'open', label: 'Question ouverte' },
  { id: 'case_study', label: 'Étude de cas' },
  { id: 'table_document', label: 'Question avec tableau / document' },
];

const inputCls =
  'min-h-[42px] w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3 text-xs text-white placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none';

export function TeacherExamsView({ user, domains, onNotice }: TeacherExamsViewProps) {
  const [exams, setExams] = useState<TeacherExamRecord[]>([]);
  const [bankQuestions, setBankQuestions] = useState<ExamQuestion[]>([]);
  const [catalog, setCatalog] = useState<LearningCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [subView, setSubView] = useState<'list' | 'editor' | 'submissions'>('list');

  // Editor state
  const allowedDomains = useMemo(
    () =>
      user.role === 'admin_principal'
        ? domains
        : domains.filter((d) => user.domainIds.includes(d.id)),
    [domains, user.domainIds, user.role],
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [mode, setMode] = useState<ExamMode>('official');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState(
    'Lis attentivement chaque énoncé avant de répondre. Tes réponses sont enregistrées automatiquement.',
  );
  const [domainId, setDomainId] = useState<string>(allowedDomains[0]?.id ?? '');
  const [selectedChapters, setSelectedChapters] = useState<string[]>([]);
  const [durationMinutes, setDurationMinutes] = useState<string>('45');
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [maxAttempts, setMaxAttempts] = useState<number>(1);
  const [passingScorePct, setPassingScorePct] = useState<number>(50);
  const [accessCode, setAccessCode] = useState('');
  const [hideExpectedAnswersUntilClose, setHideExpectedAnswersUntilClose] = useState(true);
  const [leaderboardEnabled, setLeaderboardEnabled] = useState(false);
  const [teacherClasses, setTeacherClasses] = useState<TeacherClassSummary[]>([]);
  const [visibilityScope, setVisibilityScope] = useState<ExamVisibilityScope>('public');
  const [targetClassId, setTargetClassId] = useState<string>('');
  const [targetGroupId, setTargetGroupId] = useState<string>('');
  const [allowedStudentIds, setAllowedStudentIds] = useState<string[]>([]);
  const [classRoster, setClassRoster] = useState<StudentInClassSummary[]>([]);
  const [questions, setQuestions] = useState<Partial<ExamQuestion>[]>([]);
  const [savingExam, setSavingExam] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);

  // Quick Question Builder inputs
  const [qType, setQType] = useState<ExamQuestionType>('qcm_single');
  const [qPrompt, setQPrompt] = useState('');
  const [qPoints, setQPoints] = useState<number>(2);
  const [qChapter, setQChapter] = useState('');
  const [qOptionsText, setQOptionsText] = useState('Proposition A\nProposition B\nProposition C\nProposition D');
  const [qCorrectIndex, setQCorrectIndex] = useState<number>(0);
  const [qCorrectIndicesText, setQCorrectIndicesText] = useState('0,1');
  const [qExpectedAnswer, setQExpectedAnswer] = useState('');
  const [qNumericExpected, setQNumericExpected] = useState('');
  const [qTableMarkdown, setQTableMarkdown] = useState('');
  const [qExplanation, setQExplanation] = useState('');
  const [qRequiresManual, setQRequiresManual] = useState(false);
  const [qSourceKnowledgeId, setQSourceKnowledgeId] = useState('');

  // Submissions & Manual Grading state
  const [selectedExamForReview, setSelectedExamForReview] = useState<TeacherExamRecord | null>(null);
  const [submissions, setSubmissions] = useState<ExamAttemptRecord[]>([]);
  const [submissionStats, setSubmissionStats] = useState<TeacherExamSubmissionStats | null>(null);
  const [gradingAttempt, setGradingAttempt] = useState<ExamAttemptRecord | null>(null);
  const [manualDrafts, setManualDrafts] = useState<
    Record<string, { pointsEarned: string; feedback: string }>
  >({});
  const [savingGrades, setSavingGrades] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, cat, clsRes] = await Promise.all([
        examClient.listTeacherExams(),
        learningClient.getCatalog(),
        classClient.getTeacherClasses().catch(() => ({ classes: [] as TeacherClassSummary[] })),
      ]);
      setExams(res.exams);
      setBankQuestions(res.bankQuestions);
      setCatalog(cat);
      setTeacherClasses(clsRes.classes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement des examens.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!targetClassId || visibilityScope === 'public') {
      setClassRoster([]);
      return;
    }
    let cancelled = false;
    classClient
      .getTeacherClassDetail(targetClassId)
      .then((res) => {
        if (!cancelled) setClassRoster(res.students);
      })
      .catch(() => {
        if (!cancelled) setClassRoster([]);
      });
    return () => {
      cancelled = true;
    };
  }, [targetClassId, visibilityScope]);

  const activeCatalogDomain = useMemo(
    () => catalog?.domains.find((d) => d.id === domainId) ?? null,
    [catalog, domainId],
  );

  const domainPublishedItems = useMemo(() => {
    if (!activeCatalogDomain) return [];
    return activeCatalogDomain.chapters.flatMap((c) =>
      c.items.map((it) => ({ ...it, chapterName: c.chapter })),
    );
  }, [activeCatalogDomain]);

  const resetEditor = () => {
    setEditingId(null);
    setMode('official');
    setTitle('');
    setDescription('');
    setInstructions(
      'Lis attentivement chaque énoncé avant de répondre. Tes réponses sont enregistrées automatiquement.',
    );
    setDomainId(allowedDomains[0]?.id ?? '');
    setSelectedChapters([]);
    setDurationMinutes('45');
    setStartAt('');
    setEndAt('');
    setMaxAttempts(1);
    setPassingScorePct(50);
    setAccessCode('');
    setHideExpectedAnswersUntilClose(true);
    setLeaderboardEnabled(false);
    setVisibilityScope('public');
    setTargetClassId('');
    setTargetGroupId('');
    setAllowedStudentIds([]);
    setQuestions([]);
    setSubView('editor');
  };

  const openEditExam = (ex: TeacherExamRecord) => {
    setEditingId(ex.id);
    setMode(ex.mode);
    setTitle(ex.title);
    setDescription(ex.description);
    setInstructions(ex.instructions);
    setDomainId(ex.domainId);
    setSelectedChapters(ex.chapters);
    setDurationMinutes(ex.durationMinutes ? String(ex.durationMinutes) : '');
    setStartAt(ex.startAt ? ex.startAt.slice(0, 16) : '');
    setEndAt(ex.endAt ? ex.endAt.slice(0, 16) : '');
    setMaxAttempts(ex.maxAttempts);
    setPassingScorePct(ex.passingScorePct);
    setAccessCode('');
    setHideExpectedAnswersUntilClose(ex.hideExpectedAnswersUntilClose);
    setLeaderboardEnabled(ex.leaderboardEnabled);
    setVisibilityScope(ex.visibilityScope ?? 'public');
    setTargetClassId(ex.classId ?? '');
    setTargetGroupId(ex.groupId ?? '');
    setAllowedStudentIds(ex.allowedStudentIds ?? []);
    setQuestions(ex.questions);
    setSubView('editor');
  };

  const handleAddQuestionToExam = () => {
    if (!qPrompt.trim()) {
      setError('Saisis l’énoncé de la question avant de l’ajouter.');
      return;
    }
    const opts =
      qType === 'qcm_single' || qType === 'qcm_multi'
        ? qOptionsText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;

    const multiIndices =
      qType === 'qcm_multi'
        ? qCorrectIndicesText
            .split(',')
            .map((n) => Number(n.trim()))
            .filter((n) => Number.isInteger(n) && n >= 0)
        : undefined;

    const numVal = qNumericExpected.trim() ? Number(qNumericExpected.replace(',', '.')) : undefined;
    const chosenChapter =
      qChapter.trim() ||
      selectedChapters[0] ||
      activeCatalogDomain?.chapters[0]?.chapter ||
      'Chapitre général';

    const linkedItem = domainPublishedItems.find((i) => i.id === qSourceKnowledgeId);
    const newQ: Partial<ExamQuestion> = {
      id: `eq-draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      order: questions.length + 1,
      type: qType,
      prompt: qPrompt.trim(),
      points: Math.max(0.5, qPoints),
      options: opts,
      correctOptionIndex: qType === 'qcm_single' ? qCorrectIndex : undefined,
      correctOptionIndices: multiIndices,
      expectedAnswer: qExpectedAnswer.trim() || undefined,
      numericExpected: Number.isFinite(numVal) ? numVal : undefined,
      tableMarkdown: qTableMarkdown.trim() || undefined,
      explanation: qExplanation.trim() || qExpectedAnswer.trim(),
      requiresManualReview:
        qRequiresManual || qType === 'open' || qType === 'case_study' || qType === 'table_document',
      domainId,
      chapter: chosenChapter,
      sourceKnowledgeIds: linkedItem ? [linkedItem.id] : [],
      validationStatus: linkedItem ? 'published' : 'draft',
    };

    setQuestions((prev) => [...prev, newQ]);
    setQPrompt('');
    setQExpectedAnswer('');
    setQNumericExpected('');
    setQTableMarkdown('');
    setQExplanation('');
    setError(null);
  };

  const handleSaveExam = async (publishNow: boolean) => {
    setError(null);
    if (!title.trim() || !domainId) {
      setError('Le titre et le domaine sont obligatoires.');
      return;
    }
    setSavingExam(true);
    try {
      const payload = {
        mode,
        title: title.trim(),
        description: description.trim(),
        instructions: instructions.trim(),
        domainId,
        chapters: selectedChapters,
        durationMinutes: durationMinutes.trim() ? Number(durationMinutes) : null,
        startAt: startAt ? new Date(startAt).toISOString() : undefined,
        endAt: endAt ? new Date(endAt).toISOString() : undefined,
        maxAttempts,
        passingScorePct,
        accessCode: accessCode.trim() || undefined,
        hideExpectedAnswersUntilClose,
        leaderboardEnabled,
        visibilityScope: mode === 'official' ? visibilityScope : ('public' as const),
        classId: mode === 'official' && visibilityScope !== 'public' ? targetClassId || undefined : undefined,
        groupId: mode === 'official' && visibilityScope === 'group' ? targetGroupId || undefined : undefined,
        allowedStudentIds:
          mode === 'official' && visibilityScope === 'selected_students'
            ? allowedStudentIds
            : undefined,
        questions,
        status: publishNow ? ('published' as const) : ('draft' as const),
      };

      let savedId = editingId;
      if (editingId) {
        const res = await examClient.updateTeacherExam(editingId, payload);
        savedId = res.exam.id;
      } else {
        const res = await examClient.createTeacherExam(payload);
        savedId = res.exam.id;
      }

      if (publishNow && savedId) {
        await examClient.publishTeacherExam(savedId);
        onNotice('Examen publié avec succès.');
      } else {
        onNotice('Examen enregistré.');
      }

      await loadAll();
      setSubView('list');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSavingExam(false);
    }
  };

  const handleGenerateQuestionsForCurrentExam = async () => {
    if (!editingId) {
      setError('Enregistre d’abord le brouillon de l’examen pour générer des questions depuis le cours publié.');
      return;
    }
    setGeneratingAi(true);
    setError(null);
    try {
      const res = await examClient.generateTeacherExamQuestions(editingId, {
        count: 3,
        questionTypes: ['qcm_single', 'calculation', 'open'],
        chapters: selectedChapters,
        append: true,
      });
      setQuestions((prev) => [...prev, ...res.generatedQuestions]);
      onNotice(`${res.generatedQuestions.length} question(s) générées à partir des cours publiés.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de générer des questions.');
    } finally {
      setGeneratingAi(false);
    }
  };

  const handlePublishExam = async (examId: string) => {
    try {
      await examClient.publishTeacherExam(examId);
      onNotice('Examen publié.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publication impossible.');
    }
  };

  const handleCloseExam = async (examId: string) => {
    try {
      await examClient.closeTeacherExam(examId);
      onNotice('Examen clôturé. Les copies en cours ont été finalisées.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clôture impossible.');
    }
  };

  const openSubmissions = async (exam: TeacherExamRecord) => {
    setError(null);
    setSelectedExamForReview(exam);
    setGradingAttempt(null);
    setSubView('submissions');
    try {
      const res = await examClient.getTeacherExamSubmissions(exam.id);
      setSelectedExamForReview(res.exam);
      setSubmissions(res.attempts);
      setSubmissionStats(res.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les copies.');
    }
  };

  const selectAttemptForGrading = (attempt: ExamAttemptRecord) => {
    setGradingAttempt(attempt);
    const drafts: Record<string, { pointsEarned: string; feedback: string }> = {};
    for (const q of selectedExamForReview?.questions ?? []) {
      const ans = attempt.answers[q.id];
      drafts[q.id] = {
        pointsEarned:
          typeof ans?.pointsEarned === 'number' ? String(ans.pointsEarned) : '0',
        feedback: ans?.feedback ?? '',
      };
    }
    setManualDrafts(drafts);
  };

  const handleSaveManualGrades = async (e: FormEvent) => {
    e.preventDefault();
    if (!gradingAttempt || !selectedExamForReview) return;
    setSavingGrades(true);
    setError(null);
    try {
      const grades = selectedExamForReview.questions.map((q) => {
        const d = manualDrafts[q.id];
        return {
          questionId: q.id,
          pointsEarned: Number(d?.pointsEarned ?? 0),
          feedback: d?.feedback ?? '',
        };
      });
      const res = await examClient.gradeAttemptManually(gradingAttempt.id, grades);
      setGradingAttempt(res.attempt);
      const refreshed = await examClient.getTeacherExamSubmissions(selectedExamForReview.id);
      setSubmissions(refreshed.attempts);
      setSubmissionStats(refreshed.stats);
      onNotice('Correction manuelle enregistrée et moyenne recalculée.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la notation.');
    } finally {
      setSavingGrades(false);
    }
  };

  const pendingBankQuestions = useMemo(
    () => bankQuestions.filter((q) => q.validationStatus === 'pending'),
    [bankQuestions],
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFD700]/15 text-[#FFD700]">
            <Award className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Gestion des Examens &amp; Évaluations</h2>
            <p className="text-xs text-[#9FB3D1]">
              Crée des évaluations officielles ou entraînements, supervise les copies et corrige les réponses ouvertes.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subView !== 'list' && (
            <button
              type="button"
              onClick={() => {
                setSubView('list');
                setGradingAttempt(null);
              }}
              className="min-h-[38px] rounded-xl border border-white/[0.14] px-3.5 text-xs font-medium text-[#C3D1E6] hover:text-white"
            >
              Retour à la liste
            </button>
          )}
          <button
            type="button"
            onClick={resetEditor}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FFD700] px-4 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Nouvel examen</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/35 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* LIST VIEW */}
      {subView === 'list' && (
        <div className="space-y-4">
          {loading ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/70 p-6 text-center text-xs text-[#9FB3D1]">
              Chargement des examens...
            </div>
          ) : exams.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/50 p-6 text-center text-xs text-[#9FB3D1]">
              Aucun examen créé pour le moment. Clique sur « Nouvel examen » pour démarrer.
            </div>
          ) : (
            <div className="space-y-3">
              {exams.map((ex) => (
                <div
                  key={ex.id}
                  className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                        <span className="uppercase text-[#FFD700]">
                          {ex.mode === 'official' ? 'Officiel' : 'Personnel'}
                        </span>
                        <span className="text-white/30">·</span>
                        <span className="text-[#C3D1E6]">{ex.domainName}</span>
                        <span className="text-white/30">·</span>
                        <span className="text-emerald-300">Statut : {ex.effectiveStatus}</span>
                        {ex.className && (
                          <>
                            <span className="text-white/30">·</span>
                            <span className="text-[#FFD700]">
                              {ex.className}
                              {ex.groupName ? ` (${ex.groupName})` : ''}
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="mt-0.5 text-sm font-bold text-white">{ex.title}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 text-[11px] text-[#9FB3D1] tabular-nums">
                        <span>{ex.questions.length} question(s) · {ex.totalPoints} pts</span>
                        <span>{ex.submissionsCount ?? 0} copie(s)</span>
                        <span>Moyenne : {ex.averagePercentage ?? 0}%</span>
                        {(ex.pendingManualCopies ?? 0) > 0 && (
                          <span className="font-semibold text-amber-300">
                            {ex.pendingManualCopies} copie(s) en attente de correction
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void openSubmissions(ex)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#FFD700] px-3 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copies &amp; Notes</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditExam(ex)}
                        className="min-h-[36px] rounded-xl border border-white/[0.14] px-3 text-xs text-white hover:border-[#FFD700]/40"
                      >
                        Modifier
                      </button>

                      {ex.status === 'draft' && (
                        <button
                          type="button"
                          onClick={() => void handlePublishExam(ex.id)}
                          className="min-h-[36px] rounded-xl border border-emerald-400/40 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/10"
                        >
                          Publier
                        </button>
                      )}

                      {ex.effectiveStatus !== 'closed' && ex.status !== 'draft' && (
                        <button
                          type="button"
                          onClick={() => void handleCloseExam(ex.id)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-amber-400/40 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/10"
                        >
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          <span>Clôturer</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Admin Question Validation Queue */}
          {user.role === 'admin_principal' && pendingBankQuestions.length > 0 && (
            <div className="rounded-2xl border border-[#FFD700]/30 bg-[#0B2348] p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#FFD700]">
                Questions personnalisées en attente de validation ({pendingBankQuestions.length})
              </h3>
              {pendingBankQuestions.map((bq) => (
                <div
                  key={bq.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#061735] p-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-white">{bq.prompt}</div>
                    <div className="text-[11px] text-[#9FB3D1]">
                      Par {bq.authorName} · {bq.chapter} · {bq.points} pts
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void examClient.validateBankQuestion(bq.id, 'publish').then(() => loadAll())
                      }
                      className="rounded-lg bg-emerald-500/20 px-3 py-1.5 font-semibold text-emerald-300"
                    >
                      Valider
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void examClient
                          .validateBankQuestion(bq.id, 'reject', 'À reformuler.')
                          .then(() => loadAll())
                      }
                      className="rounded-lg bg-red-500/20 px-3 py-1.5 font-semibold text-red-200"
                    >
                      Rejeter
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* EDITOR VIEW */}
      {subView === 'editor' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">
              {editingId ? 'Modifier l’examen' : 'Paramètres du nouvel examen'}
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] text-[#C3D1E6]">Type d’examen</label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as ExamMode)}
                  className={inputCls}
                >
                  <option value="official">Examen officiel (noté)</option>
                  <option value="personal">Modèle personnel (entraînement)</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] text-[#C3D1E6]">Titre de l’examen</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex. : Évaluation Semestrielle — Ratios Prudentiels Bâle III"
                  className={inputCls}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] text-[#C3D1E6]">Domaine</label>
                <select
                  value={domainId}
                  onChange={(e) => {
                    setDomainId(e.target.value);
                    setSelectedChapters([]);
                  }}
                  className={inputCls}
                >
                  {allowedDomains.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-[#C3D1E6]">
                  Durée limite en minutes (vide = non chronométré)
                </label>
                <input
                  type="number"
                  min={1}
                  max={360}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  placeholder="Ex. : 45"
                  className={inputCls}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] text-[#C3D1E6]">Ouverture (optionnel)</label>
                <input
                  type="datetime-local"
                  value={startAt}
                  onChange={(e) => setStartAt(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[#C3D1E6]">Clôture (optionnel)</label>
                <input
                  type="datetime-local"
                  value={endAt}
                  onChange={(e) => setEndAt(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[#C3D1E6]">Tentatives max</label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(Math.max(1, Number(e.target.value) || 1))}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[#C3D1E6]">Seuil réussite (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={passingScorePct}
                  onChange={(e) => setPassingScorePct(Math.max(0, Math.min(100, Number(e.target.value) || 50)))}
                  className={inputCls}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] text-[#C3D1E6]">
                  Code d’accès classe / groupe (optionnel)
                </label>
                <input
                  type="text"
                  value={accessCode}
                  onChange={(e) => setAccessCode(e.target.value)}
                  placeholder="Laisser vide pour accès ouvert"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[#C3D1E6]">Description</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Résumé de l'évaluation..."
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-[#C3D1E6]">Consignes aux étudiants</label>
              <textarea
                rows={2}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="w-full rounded-xl border border-white/[0.14] bg-[#061735] p-3 text-xs text-white focus:border-[#FFD700] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-[#E2EAF6]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideExpectedAnswersUntilClose}
                  onChange={(e) => setHideExpectedAnswersUntilClose(e.target.checked)}
                />
                <span>Masquer les réponses attendues jusqu’à la clôture officielle</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={leaderboardEnabled}
                  onChange={(e) => setLeaderboardEnabled(e.target.checked)}
                />
                <span>Activer le classement optionnel respectueux de la confidentialité</span>
              </label>
            </div>

            {mode === 'official' && (
              <div className="rounded-xl border border-white/[0.1] bg-[#061735] p-4 space-y-3">
                <div className="text-xs font-semibold text-[#FFD700]">
                  Public ciblé de l’examen officiel
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] text-[#C3D1E6]">Visibilité</label>
                    <select
                      value={visibilityScope}
                      onChange={(e) => {
                        const next = e.target.value as ExamVisibilityScope;
                        setVisibilityScope(next);
                        if (next !== 'public' && !targetClassId && teacherClasses[0]) {
                          setTargetClassId(teacherClasses[0].id);
                        }
                      }}
                      className={inputCls}
                    >
                      <option value="public">Tous les étudiants (public)</option>
                      <option value="class">Une classe spécifique</option>
                      <option value="group">Un groupe spécifique</option>
                      <option value="selected_students">Étudiants sélectionnés</option>
                    </select>
                  </div>

                  {visibilityScope !== 'public' && (
                    <div>
                      <label className="mb-1 block text-[11px] text-[#C3D1E6]">Classe cible</label>
                      <select
                        value={targetClassId}
                        onChange={(e) => {
                          setTargetClassId(e.target.value);
                          setTargetGroupId('');
                          setAllowedStudentIds([]);
                        }}
                        className={inputCls}
                      >
                        <option value="">Sélectionner une classe...</option>
                        {teacherClasses.map((tc) => (
                          <option key={tc.id} value={tc.id}>
                            {tc.name} ({tc.studyLevel})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {visibilityScope === 'group' && (
                    <div>
                      <label className="mb-1 block text-[11px] text-[#C3D1E6]">Groupe cible</label>
                      <select
                        value={targetGroupId}
                        onChange={(e) => setTargetGroupId(e.target.value)}
                        className={inputCls}
                      >
                        <option value="">Sélectionner un groupe...</option>
                        {(teacherClasses.find((tc) => tc.id === targetClassId)?.groups ?? []).map(
                          (g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ),
                        )}
                      </select>
                    </div>
                  )}
                </div>

                {visibilityScope === 'selected_students' && targetClassId && (
                  <div>
                    <div className="mb-1.5 text-[11px] text-[#C3D1E6]">
                      Étudiants autorisés ({allowedStudentIds.length} sélectionné(s))
                    </div>
                    {classRoster.length === 0 ? (
                      <p className="text-[11px] text-[#9FB3D1]">
                        Aucun étudiant inscrit dans cette classe pour le moment.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-3 rounded-lg border border-white/[0.08] bg-[#081C3F] p-2.5 text-xs">
                        {classRoster.map((st) => (
                          <label key={st.studentId} className="inline-flex items-center gap-1.5 text-white">
                            <input
                              type="checkbox"
                              checked={allowedStudentIds.includes(st.studentId)}
                              onChange={(e) =>
                                setAllowedStudentIds((prev) =>
                                  e.target.checked
                                    ? [...prev, st.studentId]
                                    : prev.filter((id) => id !== st.studentId),
                                )
                              }
                            />
                            <span>{st.fullName}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Question Composer */}
          <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">
                Questions de l’examen ({questions.length})
              </h3>
              {editingId && (
                <button
                  type="button"
                  disabled={generatingAi}
                  onClick={() => void handleGenerateQuestionsForCurrentExam()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#FFD700]/40 bg-[#FFD700]/10 px-3 text-xs font-semibold text-[#FFD700] hover:bg-[#FFD700]/20 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{generatingAi ? 'Génération...' : 'Générer depuis les cours publiés'}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/[0.08] bg-[#061735] p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <select
                  value={qType}
                  onChange={(e) => setQType(e.target.value as ExamQuestionType)}
                  className={inputCls}
                >
                  {QUESTION_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={qChapter}
                  onChange={(e) => setQChapter(e.target.value)}
                  placeholder="Chapitre"
                  className={inputCls}
                />
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={qPoints}
                  onChange={(e) => setQPoints(Number(e.target.value) || 2)}
                  placeholder="Points"
                  className={inputCls}
                />
                <select
                  value={qSourceKnowledgeId}
                  onChange={(e) => setQSourceKnowledgeId(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Source publiée associée (recommandé)</option>
                  {domainPublishedItems.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.code} — {it.title}
                    </option>
                  ))}
                </select>
              </div>

              <textarea
                rows={2}
                value={qPrompt}
                onChange={(e) => setQPrompt(e.target.value)}
                placeholder="Énoncé complet de la question..."
                className="w-full rounded-xl border border-white/[0.14] bg-[#081C3F] p-3 text-xs text-white focus:border-[#FFD700] focus:outline-none"
              />

              {(qType === 'qcm_single' || qType === 'qcm_multi') && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <textarea
                    rows={3}
                    value={qOptionsText}
                    onChange={(e) => setQOptionsText(e.target.value)}
                    placeholder="Une proposition par ligne..."
                    className="w-full rounded-xl border border-white/[0.14] bg-[#081C3F] p-3 text-xs text-white"
                  />
                  {qType === 'qcm_single' ? (
                    <div>
                      <label className="mb-1 block text-[11px] text-[#9FB3D1]">
                        Indice bonne réponse (0 = 1ère ligne)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={qCorrectIndex}
                        onChange={(e) => setQCorrectIndex(Math.max(0, Number(e.target.value) || 0))}
                        className={inputCls}
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="mb-1 block text-[11px] text-[#9FB3D1]">
                        Indices corrects séparés par des virgules (ex: 0,2)
                      </label>
                      <input
                        type="text"
                        value={qCorrectIndicesText}
                        onChange={(e) => setQCorrectIndicesText(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  )}
                </div>
              )}

              {qType === 'table_document' && (
                <textarea
                  rows={3}
                  value={qTableMarkdown}
                  onChange={(e) => setQTableMarkdown(e.target.value)}
                  placeholder="Tableau Markdown ou extrait documentaire joint..."
                  className="w-full rounded-xl border border-white/[0.14] bg-[#081C3F] p-3 font-mono text-xs text-white"
                />
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={qExpectedAnswer}
                  onChange={(e) => setQExpectedAnswer(e.target.value)}
                  placeholder="Réponse attendue / corrigé type..."
                  className={inputCls}
                />
                {qType === 'calculation' ? (
                  <input
                    type="text"
                    value={qNumericExpected}
                    onChange={(e) => setQNumericExpected(e.target.value)}
                    placeholder="Valeur numérique attendue (optionnel pour correction auto)"
                    className={inputCls}
                  />
                ) : (
                  <input
                    type="text"
                    value={qExplanation}
                    onChange={(e) => setQExplanation(e.target.value)}
                    placeholder="Explication pédagogique issue du cours..."
                    className={inputCls}
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-[#C3D1E6]">
                  <input
                    type="checkbox"
                    checked={qRequiresManual}
                    onChange={(e) => setQRequiresManual(e.target.checked)}
                  />
                  <span>Exiger une correction manuelle de l’enseignant</span>
                </label>

                <button
                  type="button"
                  onClick={handleAddQuestionToExam}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FFD700] px-4 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ajouter la question</span>
                </button>
              </div>
            </div>

            {questions.length > 0 && (
              <div className="space-y-2">
                {questions.map((q, idx) => (
                  <div
                    key={q.id ?? idx}
                    className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#061735] p-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[#FFD700]">
                        Q{idx + 1} · {q.type} · {q.points} pts · {q.chapter}
                      </div>
                      <div className="mt-0.5 text-white">{q.prompt}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setQuestions((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="Supprimer la question"
                      className="rounded-lg p-1.5 text-red-300 hover:bg-red-500/15"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={savingExam}
                onClick={() => void handleSaveExam(false)}
                className="min-h-[42px] rounded-xl border border-white/[0.15] px-4 text-xs font-semibold text-white hover:border-[#FFD700]/40 disabled:opacity-50"
              >
                Enregistrer en brouillon
              </button>
              <button
                type="button"
                disabled={savingExam || questions.length === 0}
                onClick={() => void handleSaveExam(true)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FFD700] px-5 text-xs font-bold text-[#061735] hover:bg-[#FFE44D] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Enregistrer et publier</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUBMISSIONS & MANUAL GRADING VIEW */}
      {subView === 'submissions' && selectedExamForReview && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#FFD700]">
                  Suivi des participants · {selectedExamForReview.domainName}
                </div>
                <h3 className="text-base font-bold text-white">{selectedExamForReview.title}</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void examClient.downloadExport(selectedExamForReview.id, 'csv')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/[0.14] px-3 text-xs font-medium text-white hover:border-[#FFD700]/40"
                >
                  <Download className="h-3.5 w-3.5 text-[#FFD700]" aria-hidden="true" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => void examClient.downloadExport(selectedExamForReview.id, 'json')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/[0.14] px-3 text-xs font-medium text-white hover:border-[#FFD700]/40"
                >
                  <Download className="h-3.5 w-3.5 text-[#FFD700]" aria-hidden="true" />
                  <span>Export JSON</span>
                </button>
              </div>
            </div>

            {submissionStats && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-3">
                  <div className="text-[11px] text-[#9FB3D1]">Participants</div>
                  <div className="text-lg font-bold text-white tabular-nums">
                    {submissionStats.participantsCount}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-3">
                  <div className="text-[11px] text-[#9FB3D1]">Copies soumises</div>
                  <div className="text-lg font-bold text-white tabular-nums">
                    {submissionStats.submissionsCount}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-3">
                  <div className="text-[11px] text-[#9FB3D1]">À corriger</div>
                  <div className="text-lg font-bold text-amber-300 tabular-nums">
                    {submissionStats.pendingManualCount}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-3">
                  <div className="text-[11px] text-[#9FB3D1]">Moyenne</div>
                  <div className="text-lg font-bold text-[#FFD700] tabular-nums">
                    {submissionStats.averagePercentage}%
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-3">
                  <div className="text-[11px] text-[#9FB3D1]">Réussite</div>
                  <div className="text-lg font-bold text-emerald-300 tabular-nums">
                    {submissionStats.passRate}%
                  </div>
                </div>
              </div>
            )}
          </div>

          {submissions.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/50 p-6 text-center text-xs text-[#9FB3D1]">
              Aucune copie soumise pour cet examen pour le moment.
            </div>
          ) : (
            <div className="space-y-2.5">
              {submissions.map((att) => (
                <div
                  key={att.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 text-xs"
                >
                  <div>
                    <div className="font-bold text-white">{att.studentName}</div>
                    <div className="mt-0.5 text-[11px] text-[#9FB3D1] tabular-nums">
                      Tentative #{att.attemptNumber} · Score :{' '}
                      <strong className="text-[#FFD700]">
                        {att.scoreEarned}/{att.scoreMax} ({att.percentage}%)
                      </strong>
                      {att.pendingManualCount > 0 && (
                        <span className="ml-2 font-semibold text-amber-300">
                          · {att.pendingManualCount} question(s) en attente de correction manuelle
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectAttemptForGrading(att)}
                    className="min-h-[36px] rounded-xl bg-[#FFD700] px-3.5 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
                  >
                    {att.pendingManualCount > 0 ? 'Corriger la copie' : 'Inspecter / Modifier'}
                  </button>
                </div>
              ))}
            </div>
          )}

          {gradingAttempt && (
            <form
              onSubmit={(e) => void handleSaveManualGrades(e)}
              className="rounded-2xl border border-[#FFD700]/35 bg-[#0B2348] p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <div>
                  <h4 className="text-sm font-bold text-white">
                    Correction de la copie — {gradingAttempt.studentName}
                  </h4>
                  <p className="text-xs text-[#9FB3D1] tabular-nums">
                    Score actuel : {gradingAttempt.scoreEarned}/{gradingAttempt.scoreMax} (
                    {gradingAttempt.percentage}%)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setGradingAttempt(null)}
                  className="text-xs text-[#9FB3D1] hover:text-white"
                >
                  Fermer
                </button>
              </div>

              {selectedExamForReview.questions.map((q, idx) => {
                const ans = gradingAttempt.answers[q.id];
                const draft = manualDrafts[q.id] ?? { pointsEarned: '0', feedback: '' };
                const isPending = ans?.gradingStatus === 'pending_manual';
                return (
                  <div
                    key={q.id}
                    className="rounded-xl border border-white/[0.1] bg-[#061735] p-4 space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span className="text-[#FFD700]">
                        Question {idx + 1} ({q.type}) · Max {q.points} pts
                      </span>
                      {isPending && (
                        <span className="text-amber-300">En attente de correction</span>
                      )}
                    </div>
                    <MarkdownRenderer content={q.prompt} />
                    <div className="rounded-lg border border-white/[0.08] bg-[#081C3F] p-2.5">
                      <div className="text-[11px] text-[#9FB3D1]">Réponse de l&apos;étudiant :</div>
                      <div className="mt-1 whitespace-pre-wrap text-white">
                        {ans?.textAnswer ||
                          (typeof ans?.selectedOptionIndex === 'number' && q.options
                            ? q.options[ans.selectedOptionIndex]
                            : Array.isArray(ans?.selectedOptionIndices) && q.options
                              ? ans.selectedOptionIndices.map((i) => q.options?.[i]).join(', ')
                              : 'Aucune réponse')}
                      </div>
                    </div>
                    {q.expectedAnswer && (
                      <div className="text-[11px] text-emerald-300">
                        Réponse attendue : {q.expectedAnswer}
                      </div>
                    )}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4 pt-1">
                      <div>
                        <label className="mb-1 block text-[11px] text-[#C3D1E6]">
                          Note (/ {q.points})
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={q.points}
                          step={0.25}
                          value={draft.pointsEarned}
                          onChange={(e) =>
                            setManualDrafts((prev) => ({
                              ...prev,
                              [q.id]: { ...draft, pointsEarned: e.target.value },
                            }))
                          }
                          className={inputCls}
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="mb-1 block text-[11px] text-[#C3D1E6]">
                          Commentaire pédagogique
                        </label>
                        <input
                          type="text"
                          value={draft.feedback}
                          onChange={(e) =>
                            setManualDrafts((prev) => ({
                              ...prev,
                              [q.id]: { ...draft, feedback: e.target.value },
                            }))
                          }
                          placeholder="Appréciation ou justification selon le cours..."
                          className={inputCls}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              <button
                type="submit"
                disabled={savingGrades}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FFD700] px-5 text-xs font-bold text-[#061735] hover:bg-[#FFE44D] disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>{savingGrades ? 'Enregistrement...' : 'Enregistrer les notes'}</span>
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
