import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import { getPublishedItemsOnly } from '../knowledge/learningEngine.ts';
import { centralSearchIndex, isItemPublished } from '../knowledge/searchIndex.ts';
import { knowledgeRepository } from '../knowledge/storageAdapters.ts';
import {
  createAuthMiddleware,
  hashSessionToken,
  type AuthenticatedRequest,
} from '../teacher/auth.ts';
import { teacherStore } from '../teacher/store.ts';
import type { ExamVisibilityScope, PublicUser } from '../teacher/types.ts';
import {
  canStudentAccessExamByClassScope,
  canTeacherAccessClass,
  canTeacherAccessGroup,
} from '../classes/classAnalytics.ts';
import {
  buildExamLeaderboard,
  computeServerDeadlineIso,
  generateGroundedExamQuestions,
  getEffectiveExamStatus,
  gradeExamAttempt,
  hashExamAccessCode,
  isAttemptTimedOut,
  recomputeAttemptSummary,
  roundScore,
  sanitizeAttemptForStudent,
  shouldExposeExpectedAnswers,
  verifyExamAccessCode,
} from './examEngine.ts';
import type {
  ExamAnswerRecord,
  ExamAttempt,
  ExamDefinition,
  ExamQuestion,
  ExamQuestionType,
  StudentExamSummary,
} from './types.ts';

const ALLOWED_QUESTION_TYPES = new Set<ExamQuestionType>([
  'qcm_single',
  'qcm_multi',
  'open',
  'short_answer',
  'calculation',
  'case_study',
  'table_document',
]);

function genId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

function resolveOptionalUser(req: Request): PublicUser | null {
  const authHeader = req.header('authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  return teacherStore.resolveUserByTokenHash(hashSessionToken(match[1].trim()));
}

function canTeacherManageExam(user: PublicUser, exam: ExamDefinition): boolean {
  if (user.role === 'admin_principal') return true;
  if (user.role !== 'enseignant') return false;
  if (exam.ownerStudentId && exam.ownerStudentId !== user.id) return false;
  if (exam.classId) {
    return canTeacherAccessClass(user, exam.classId);
  }
  return exam.authorId === user.id || user.domainIds.includes(exam.domainId);
}

const ALLOWED_VISIBILITY_SCOPES = new Set<ExamVisibilityScope>([
  'public',
  'class',
  'group',
  'selected_students',
]);

function resolveExamTargeting(
  body: Record<string, unknown>,
  user: PublicUser,
  existing?: ExamDefinition,
):
  | {
      ok: true;
      visibilityScope: ExamVisibilityScope;
      classId?: string;
      className?: string;
      groupId?: string;
      groupName?: string;
      allowedStudentIds?: string[];
    }
  | { ok: false; status: number; message: string } {
  const rawScope =
    typeof body.visibilityScope === 'string'
      ? body.visibilityScope
      : existing?.visibilityScope ?? 'public';
  const visibilityScope: ExamVisibilityScope = ALLOWED_VISIBILITY_SCOPES.has(
    rawScope as ExamVisibilityScope,
  )
    ? (rawScope as ExamVisibilityScope)
    : 'public';

  if (visibilityScope === 'public') {
    return {
      ok: true,
      visibilityScope: 'public',
      classId: undefined,
      className: undefined,
      groupId: undefined,
      groupName: undefined,
      allowedStudentIds: undefined,
    };
  }

  const classId =
    typeof body.classId === 'string'
      ? body.classId.trim()
      : existing?.classId ?? '';
  if (!classId) {
    return {
      ok: false,
      status: 400,
      message: 'Sélectionne une classe cible pour cet examen.',
    };
  }
  const cls = teacherStore.getClassById(classId);
  if (!cls) {
    return { ok: false, status: 404, message: 'Classe cible introuvable.' };
  }
  if (!canTeacherAccessClass(user, cls.id)) {
    return {
      ok: false,
      status: 403,
      message: 'Tu n’as pas d’affectation active sur cette classe.',
    };
  }

  let groupId: string | undefined;
  let groupName: string | undefined;
  if (visibilityScope === 'group') {
    const rawGroupId =
      typeof body.groupId === 'string'
        ? body.groupId.trim()
        : existing?.groupId ?? '';
    if (!rawGroupId) {
      return {
        ok: false,
        status: 400,
        message: 'Sélectionne un groupe cible pour cet examen.',
      };
    }
    const grp = teacherStore.getClassGroupById(rawGroupId);
    if (!grp || grp.classId !== cls.id) {
      return { ok: false, status: 404, message: 'Groupe cible introuvable dans cette classe.' };
    }
    if (!canTeacherAccessGroup(user, cls.id, grp.id)) {
      return {
        ok: false,
        status: 403,
        message: 'Tu n’es pas affecté à ce groupe.',
      };
    }
    groupId = grp.id;
    groupName = grp.name;
  }

  let allowedStudentIds: string[] | undefined;
  if (visibilityScope === 'selected_students') {
    const list = Array.isArray(body.allowedStudentIds)
      ? body.allowedStudentIds.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : existing?.allowedStudentIds ?? [];
    if (list.length === 0) {
      return {
        ok: false,
        status: 400,
        message: 'Sélectionne au moins un étudiant autorisé.',
      };
    }
    allowedStudentIds = Array.from(new Set(list));
  }

  return {
    ok: true,
    visibilityScope,
    classId: cls.id,
    className: cls.name,
    groupId,
    groupName,
    allowedStudentIds,
  };
}

function sanitizeQuestionInput(
  rawList: unknown,
  domainId: string,
  actor: PublicUser,
  defaultChapter: string,
): ExamQuestion[] {
  if (!Array.isArray(rawList)) return [];
  const nowIso = new Date().toISOString();
  const publishedItems = getPublishedItemsOnly();
  const byId = new Map(publishedItems.map((it) => [it.id, it]));

  const sanitized: ExamQuestion[] = [];
  for (const [idx, raw] of rawList.entries()) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const rawType = typeof obj.type === 'string' ? obj.type : 'qcm_single';
    const type: ExamQuestionType = ALLOWED_QUESTION_TYPES.has(rawType as ExamQuestionType)
      ? (rawType as ExamQuestionType)
      : 'open';
    const prompt = typeof obj.prompt === 'string' ? obj.prompt.trim().slice(0, 4000) : '';
    if (!prompt) continue;

    const pointsRaw = Number(obj.points);
    const points = Number.isFinite(pointsRaw) && pointsRaw > 0 ? Math.min(100, roundScore(pointsRaw)) : 2;
    const chapter =
      typeof obj.chapter === 'string' && obj.chapter.trim()
        ? obj.chapter.trim().slice(0, 200)
        : defaultChapter || 'Chapitre général';

    const sourceKnowledgeIds = Array.isArray(obj.sourceKnowledgeIds)
      ? obj.sourceKnowledgeIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .slice(0, 8)
      : [];

    const resolvedSources = sourceKnowledgeIds
      .map((id) => centralSearchIndex.getEntry(id)?.item ?? byId.get(id))
      .filter((it): it is NonNullable<typeof it> => Boolean(it && isItemPublished(it)))
      .map((it) => ({
        knowledgeId: it.id,
        code: it.code,
        title: it.title,
        author: it.author,
        moderatorName: it.moderatorName ?? null,
        publishedAt: it.publishedAt ?? null,
        version: it.version,
        sourceDocumentName: it.sourceDocumentName ?? it.sources[0]?.title ?? null,
        sourcePage: it.sourcePage ?? null,
        sourceReference: it.sources[0]?.reference ?? it.code,
        sourceAttribution:
          it.moderatorName && it.publishedAt
            ? `Source : mod/${it.moderatorName}/${new Date(it.publishedAt).toLocaleDateString('fr-FR').replace(/\//g, '-')}`
            : null,
        isTestData: it.isTestData,
      }));

    const options =
      type === 'qcm_single' || type === 'qcm_multi'
        ? (Array.isArray(obj.options) ? obj.options : [])
            .filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
            .map((o) => o.trim().slice(0, 600))
            .slice(0, 8)
        : undefined;

    const correctOptionIndex =
      type === 'qcm_single' && options && options.length > 0
        ? Math.max(0, Math.min(options.length - 1, Number(obj.correctOptionIndex) || 0))
        : undefined;

    const correctOptionIndices =
      type === 'qcm_multi' && options && options.length > 0
        ? (Array.isArray(obj.correctOptionIndices) ? obj.correctOptionIndices : [])
            .map((i) => Number(i))
            .filter((i) => Number.isInteger(i) && i >= 0 && i < options.length)
        : undefined;

    const numericExpected =
      typeof obj.numericExpected === 'number' && Number.isFinite(obj.numericExpected)
        ? obj.numericExpected
        : undefined;
    const numericTolerance =
      typeof obj.numericTolerance === 'number' && Number.isFinite(obj.numericTolerance) && obj.numericTolerance >= 0
        ? obj.numericTolerance
        : undefined;

    const rawValStatus =
      typeof obj.validationStatus === 'string' ? obj.validationStatus : undefined;
    const validationStatus =
      actor.role === 'admin_principal'
        ? rawValStatus === 'draft' || rawValStatus === 'pending' || rawValStatus === 'rejected'
          ? rawValStatus
          : 'published'
        : resolvedSources.length > 0 && rawValStatus === 'published'
          ? 'published'
          : rawValStatus === 'pending'
            ? 'pending'
            : 'draft';

    sanitized.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : genId('eq'),
      order: idx + 1,
      type,
      prompt,
      points,
      options,
      correctOptionIndex,
      correctOptionIndices,
      expectedAnswer:
        typeof obj.expectedAnswer === 'string'
          ? obj.expectedAnswer.trim().slice(0, 5000)
          : undefined,
      acceptableAnswers: Array.isArray(obj.acceptableAnswers)
        ? obj.acceptableAnswers
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 400))
        : undefined,
      numericExpected,
      numericTolerance,
      numericUnit:
        typeof obj.numericUnit === 'string' && obj.numericUnit.trim()
          ? obj.numericUnit.trim().slice(0, 40)
          : undefined,
      requiresManualReview:
        typeof obj.requiresManualReview === 'boolean' ? obj.requiresManualReview : undefined,
      gradingCriteria:
        typeof obj.gradingCriteria === 'string'
          ? obj.gradingCriteria.trim().slice(0, 2000)
          : undefined,
      tableMarkdown:
        typeof obj.tableMarkdown === 'string' && obj.tableMarkdown.trim()
          ? obj.tableMarkdown.trim().slice(0, 8000)
          : undefined,
      attachmentNote:
        typeof obj.attachmentNote === 'string' && obj.attachmentNote.trim()
          ? obj.attachmentNote.trim().slice(0, 2000)
          : undefined,
      explanation:
        typeof obj.explanation === 'string'
          ? obj.explanation.trim().slice(0, 4000)
          : typeof obj.expectedAnswer === 'string'
            ? obj.expectedAnswer.trim().slice(0, 4000)
            : '',
      domainId,
      chapter,
      sourceKnowledgeIds,
      sources: resolvedSources,
      validationStatus,
      authorId: typeof obj.authorId === 'string' ? obj.authorId : actor.id,
      authorName: typeof obj.authorName === 'string' ? obj.authorName : actor.fullName,
      validatedBy: validationStatus === 'published' ? actor.fullName : undefined,
      validatedAt: validationStatus === 'published' ? nowIso : undefined,
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : nowIso,
      updatedAt: nowIso,
    });
  }
  return sanitized;
}

function buildStudentExamSummary(
  exam: ExamDefinition,
  user: PublicUser | null,
  nowMs = Date.now(),
): StudentExamSummary {
  const effectiveStatus = getEffectiveExamStatus(exam, nowMs);
  const myAttempts = user
    ? teacherStore.listExamAttempts({ examId: exam.id, studentId: user.id })
    : [];
  const inProgress = myAttempts.find((a) => a.status === 'in_progress' && !isAttemptTimedOut(a, nowMs));
  const completedAttempts = myAttempts.filter((a) => a.status !== 'in_progress');
  const bestPct =
    completedAttempts.length > 0
      ? Math.max(...completedAttempts.map((a) => a.percentage))
      : null;

  let canStart = effectiveStatus === 'open' && exam.questions.length > 0;
  let availabilityReason: string | undefined;
  if (effectiveStatus === 'upcoming') {
    availabilityReason = `Ouverture prévue le ${new Date(exam.startAt!).toLocaleString('fr-FR')}.`;
    canStart = false;
  } else if (effectiveStatus === 'closed') {
    availabilityReason = 'Cet examen est clôturé.';
    canStart = false;
  } else if (effectiveStatus === 'draft') {
    availabilityReason = 'Cet examen n’est pas encore publié.';
    canStart = false;
  } else if (!inProgress && completedAttempts.length >= exam.maxAttempts) {
    availabilityReason = `Nombre maximal de tentatives atteint (${exam.maxAttempts}).`;
    canStart = false;
  }

  const dedupSources = new Map<string, ExamQuestion['sources'][number]>();
  const qTypes = new Set<ExamQuestionType>();
  for (const q of exam.questions) {
    qTypes.add(q.type);
    for (const s of q.sources ?? []) {
      if (!dedupSources.has(s.knowledgeId)) {
        dedupSources.set(s.knowledgeId, s);
      }
    }
  }

  return {
    id: exam.id,
    mode: exam.mode,
    title: exam.title,
    description: exam.description,
    instructions: exam.instructions,
    domainId: exam.domainId,
    domainName: exam.domainName,
    chapters: exam.chapters,
    durationMinutes: exam.durationMinutes,
    startAt: exam.startAt,
    endAt: exam.endAt,
    maxAttempts: exam.maxAttempts,
    totalPoints: exam.totalPoints,
    passingScorePct: exam.passingScorePct,
    hasAccessCode: exam.hasAccessCode,
    hideExpectedAnswersUntilClose: exam.hideExpectedAnswersUntilClose,
    leaderboardEnabled: exam.leaderboardEnabled,
    status: exam.status,
    effectiveStatus,
    questionCount: exam.questions.length,
    questionTypes: Array.from(qTypes),
    authorName: exam.authorName,
    myAttemptsCount: completedAttempts.length,
    myInProgressAttemptId: inProgress?.id ?? null,
    myLastAttemptId: completedAttempts[0]?.id ?? null,
    myBestPercentage: bestPct,
    canStart,
    availabilityReason,
    visibilityScope: exam.visibilityScope ?? 'public',
    classId: exam.classId,
    className: exam.className,
    groupId: exam.groupId,
    groupName: exam.groupName,
    sources: Array.from(dedupSources.values()),
    createdAt: exam.createdAt,
  };
}

async function finalizeTimedOutAttemptsForExam(exam: ExamDefinition, nowMs = Date.now()) {
  const attempts = teacherStore.listExamAttempts({ examId: exam.id });
  for (const att of attempts) {
    if (att.status === 'in_progress' && isAttemptTimedOut(att, nowMs)) {
      const graded = await gradeExamAttempt(exam, att, {
        autoSubmitted: true,
        timedOut: true,
      });
      teacherStore.saveExamAttempt(graded);
    }
  }
}

export function createExamRouter() {
  const router = express.Router();
  const { requireAuth, requireAdmin, requireTeacherOrAdmin } = createAuthMiddleware((tokenHash) =>
    teacherStore.resolveUserByTokenHash(tokenHash),
  );

  // =========================================================================
  // STUDENT & PUBLICLY AVAILABLE EXAMS
  // =========================================================================

  router.get('/exams/available', async (req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const user = resolveOptionalUser(req);
      const domains = await knowledgeRepository.listDomains();
      const activeDomainIds = new Set(domains.filter((d) => d.active !== false).map((d) => d.id));
      const modeFilter = typeof req.query.mode === 'string' ? req.query.mode : '';
      const domainFilter = typeof req.query.domainId === 'string' ? req.query.domainId : '';

      const nowMs = Date.now();
      const allExams = teacherStore.listExams().filter((exam) => {
        if (!activeDomainIds.has(exam.domainId)) return false;
        if (exam.status === 'draft') return false;
        if (exam.ownerStudentId && (!user || exam.ownerStudentId !== user.id)) {
          return false;
        }
        if (!canStudentAccessExamByClassScope(exam, user)) {
          return false;
        }
        if (modeFilter && exam.mode !== modeFilter) return false;
        if (domainFilter && domainFilter !== 'all' && exam.domainId !== domainFilter) return false;
        return true;
      });

      const exams = allExams.map((e) => buildStudentExamSummary(e, user, nowMs));
      res.json({
        exams,
        serverNow: new Date(nowMs).toISOString(),
      });
    } catch (err) {
      console.error('[2i-exams] available error:', err);
      res.status(500).json({ message: 'Impossible de charger la liste des examens.' });
    }
  });

  // Student creates a personal practice exam from published courses (zero teacher intervention)
  router.post(
    '/exams/personal/create',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const domainId = typeof body.domainId === 'string' ? body.domainId.trim() : '';
        const chapters = Array.isArray(body.chapters)
          ? body.chapters.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
          : [];
        const questionCountRaw = Number(body.questionCount);
        const questionCount =
          Number.isFinite(questionCountRaw) && questionCountRaw >= 1
            ? Math.min(20, Math.floor(questionCountRaw))
            : 5;
        const durationRaw =
          body.durationMinutes === null || body.durationMinutes === undefined
            ? null
            : Number(body.durationMinutes);
        const durationMinutes =
          durationRaw !== null && Number.isFinite(durationRaw) && durationRaw > 0
            ? Math.min(240, Math.floor(durationRaw))
            : null;
        const requestedTypes = Array.isArray(body.questionTypes)
          ? body.questionTypes.filter((t): t is ExamQuestionType =>
              ALLOWED_QUESTION_TYPES.has(t as ExamQuestionType),
            )
          : (['qcm_single', 'qcm_multi', 'short_answer', 'calculation', 'open'] as ExamQuestionType[]);

        if (!domainId) {
          res.status(400).json({ message: 'Sélectionne un domaine d’étude.' });
          return;
        }

        const domains = await knowledgeRepository.listDomains();
        const domain = domains.find((d) => d.id === domainId && d.active !== false);
        if (!domain) {
          res.status(404).json({ message: 'Domaine introuvable ou désactivé.' });
          return;
        }

        const generated = await generateGroundedExamQuestions({
          domainId,
          chapters,
          questionTypes: requestedTypes,
          count: questionCount,
          actor: req.user!,
        });

        if (!generated.ok || generated.questions.length === 0) {
          res.status(400).json({
            code: 'INSUFFICIENT_PUBLISHED_KNOWLEDGE',
            message:
              generated.reason ||
              'Aucune connaissance publiée ne permet de générer cet examen personnel.',
          });
          return;
        }

        const totalPoints = roundScore(
          generated.questions.reduce((acc, q) => acc + q.points, 0),
        );
        const nowIso = new Date().toISOString();
        const title =
          typeof body.title === 'string' && body.title.trim()
            ? body.title.trim().slice(0, 180)
            : `Examen blanc — ${domain.name}${chapters.length === 1 ? ` (${chapters[0]})` : ''}`;

        const exam: ExamDefinition = {
          id: genId('exm'),
          mode: 'personal',
          title,
          description: `Entraînement individuel généré exclusivement à partir des cours publiés du domaine ${domain.name}.`,
          instructions: durationMinutes
            ? `Lis attentivement chaque question. Le chronomètre serveur de ${durationMinutes} minute(s) démarre au lancement et tes réponses sont enregistrées automatiquement.`
            : 'Entraînement libre sans limite de temps. Tes réponses sont sauvegardées automatiquement à chaque saisie.',
          domainId: domain.id,
          domainName: domain.name,
          chapters:
            chapters.length > 0
              ? chapters
              : Array.from(new Set(generated.questions.map((q) => q.chapter))),
          durationMinutes,
          maxAttempts: 99,
          totalPoints,
          passingScorePct: 50,
          hasAccessCode: false,
          hideExpectedAnswersUntilClose: false,
          leaderboardEnabled: false,
          status: 'published',
          authorId: req.user!.id,
          authorName: req.user!.fullName,
          ownerStudentId: req.user!.id,
          questions: generated.questions,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        teacherStore.saveExam(exam);
        res.status(201).json({
          exam: buildStudentExamSummary(exam, req.user!),
        });
      } catch (err) {
        console.error('[2i-exams] personal/create error:', err);
        res.status(500).json({ message: 'Impossible de créer cet examen personnel.' });
      }
    },
  );

  // Start OR recover an in-progress exam attempt (enforces schedule, accessCode, maxAttempts & server timer)
  router.post(
    '/exams/:examId/start',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const exam = teacherStore.getExamById(req.params.examId);
        if (!exam) {
          res.status(404).json({ message: 'Examen introuvable.' });
          return;
        }
        if (
          exam.ownerStudentId &&
          exam.ownerStudentId !== req.user!.id &&
          req.user!.role !== 'admin_principal'
        ) {
          res.status(403).json({ message: 'Cet examen personnel est privé.' });
          return;
        }
        if (!canStudentAccessExamByClassScope(exam, req.user!)) {
          res.status(403).json({
            code: 'FORBIDDEN_CLASS_EXAM',
            message: 'Cet examen officiel est réservé aux membres de la classe ou du groupe ciblé.',
          });
          return;
        }

        const domains = await knowledgeRepository.listDomains();
        if (!domains.some((d) => d.id === exam.domainId && d.active !== false)) {
          res.status(403).json({ message: 'Le domaine de cet examen est désactivé.' });
          return;
        }

        const nowMs = Date.now();
        const effectiveStatus = getEffectiveExamStatus(exam, nowMs);
        if (effectiveStatus === 'draft') {
          res.status(400).json({ code: 'EXAM_NOT_PUBLISHED', message: 'Cet examen n’est pas encore publié.' });
          return;
        }
        if (effectiveStatus === 'upcoming') {
          res.status(403).json({
            code: 'EXAM_NOT_OPEN_YET',
            message: `Cet examen ouvrira le ${new Date(exam.startAt!).toLocaleString('fr-FR')}.`,
          });
          return;
        }
        if (effectiveStatus === 'closed') {
          res.status(403).json({ code: 'EXAM_CLOSED', message: 'Cet examen est clôturé.' });
          return;
        }

        // Check existing attempts for this student
        const existingAttempts = teacherStore.listExamAttempts({
          examId: exam.id,
          studentId: req.user!.id,
        });

        // Recover active in-progress attempt if it has not timed out!
        for (const att of existingAttempts) {
          if (att.status === 'in_progress') {
            if (isAttemptTimedOut(att, nowMs)) {
              const autoGraded = await gradeExamAttempt(exam, att, {
                autoSubmitted: true,
                timedOut: true,
              });
              teacherStore.saveExamAttempt(autoGraded);
            } else {
              res.json({
                recovered: true,
                ...sanitizeAttemptForStudent(exam, att, nowMs),
              });
              return;
            }
          }
        }

        // Validate optional class/group access code for official exams
        const body = (req.body ?? {}) as Record<string, unknown>;
        const accessCode = typeof body.accessCode === 'string' ? body.accessCode : undefined;
        if (!verifyExamAccessCode(exam, accessCode)) {
          res.status(403).json({
            code: 'INVALID_ACCESS_CODE',
            message: 'Code d’accès requis ou incorrect pour cet examen.',
          });
          return;
        }

        const finishedCount = existingAttempts.filter((a) => a.status !== 'in_progress').length;
        if (finishedCount >= exam.maxAttempts) {
          res.status(403).json({
            code: 'MAX_ATTEMPTS_REACHED',
            message: `Tu as déjà utilisé toutes tes tentatives autorisées (${exam.maxAttempts}).`,
          });
          return;
        }

        const nowIso = new Date(nowMs).toISOString();
        const serverDeadlineAt = computeServerDeadlineIso(exam, nowIso);
        const attempt: ExamAttempt = {
          id: genId('exa'),
          examId: exam.id,
          examTitle: exam.title,
          mode: exam.mode,
          domainId: exam.domainId,
          domainName: exam.domainName,
          chapters: exam.chapters,
          studentId: req.user!.id,
          studentName: req.user!.fullName,
          attemptNumber: existingAttempts.length + 1,
          status: 'in_progress',
          startedAt: nowIso,
          serverDeadlineAt,
          answers: {},
          scoreEarned: 0,
          scoreMax: exam.totalPoints,
          percentage: 0,
          correctCount: 0,
          incorrectCount: 0,
          partialCount: 0,
          unansweredCount: exam.questions.length,
          pendingManualCount: 0,
          chapterBreakdown: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        teacherStore.saveExamAttempt(attempt);
        res.status(201).json({
          recovered: false,
          ...sanitizeAttemptForStudent(exam, attempt, nowMs),
        });
      } catch (err) {
        console.error('[2i-exams] start error:', err);
        res.status(500).json({ message: 'Impossible de démarrer cet examen.' });
      }
    },
  );

  // Get attempt (recovers saved answers + server countdown; enforces auto-submit if deadline passed)
  router.get(
    '/exams/attempts/:attemptId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        res.setHeader('Cache-Control', 'no-store');
        const attempt = teacherStore.getExamAttemptById(req.params.attemptId);
        if (!attempt) {
          res.status(404).json({ message: 'Copie introuvable.' });
          return;
        }
        const exam = teacherStore.getExamById(attempt.examId);
        if (!exam) {
          res.status(404).json({ message: 'Examen associé introuvable.' });
          return;
        }

        const isOwner = attempt.studentId === req.user!.id;
        const isAllowedTeacher =
          (req.user!.role === 'admin_principal' || req.user!.role === 'enseignant') &&
          canTeacherManageExam(req.user!, exam);

        if (!isOwner && !isAllowedTeacher) {
          res.status(403).json({
            code: 'FORBIDDEN_NOT_OWNER',
            message: 'Accès interdit aux copies d’un autre étudiant.',
          });
          return;
        }

        const nowMs = Date.now();
        let currentAttempt = attempt;
        if (currentAttempt.status === 'in_progress' && isAttemptTimedOut(currentAttempt, nowMs)) {
          currentAttempt = await gradeExamAttempt(exam, currentAttempt, {
            autoSubmitted: true,
            timedOut: true,
          });
          teacherStore.saveExamAttempt(currentAttempt);
        }

        res.json(sanitizeAttemptForStudent(exam, currentAttempt, nowMs));
      } catch (err) {
        console.error('[2i-exams] get attempt error:', err);
        res.status(500).json({ message: 'Impossible de charger cette copie d’examen.' });
      }
    },
  );

  // Auto-save answers during exam (strictly rejects edits after server deadline)
  router.put(
    '/exams/attempts/:attemptId/answers',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const attempt = teacherStore.getExamAttemptById(req.params.attemptId);
        if (!attempt) {
          res.status(404).json({ message: 'Copie introuvable.' });
          return;
        }
        if (attempt.studentId !== req.user!.id) {
          res.status(403).json({
            code: 'FORBIDDEN_NOT_OWNER',
            message: 'Tu ne peux modifier que ta propre copie.',
          });
          return;
        }
        if (attempt.status !== 'in_progress') {
          res.status(409).json({
            code: 'ATTEMPT_ALREADY_SUBMITTED',
            message: 'Cet examen a déjà été soumis.',
          });
          return;
        }
        const exam = teacherStore.getExamById(attempt.examId);
        if (!exam) {
          res.status(404).json({ message: 'Examen associé introuvable.' });
          return;
        }

        const nowMs = Date.now();
        if (isAttemptTimedOut(attempt, nowMs, 3000)) {
          const timedOutGraded = await gradeExamAttempt(exam, attempt, {
            autoSubmitted: true,
            timedOut: true,
          });
          teacherStore.saveExamAttempt(timedOutGraded);
          res.status(409).json({
            code: 'TIME_EXPIRED',
            message: 'Temps écoulé : la copie a été soumise automatiquement avec vos réponses enregistrées.',
            ...sanitizeAttemptForStudent(exam, timedOutGraded, nowMs),
          });
          return;
        }

        const body = (req.body ?? {}) as Record<string, unknown>;
        const incoming =
          body.answers && typeof body.answers === 'object'
            ? (body.answers as Record<string, unknown>)
            : {};

        const validQuestionMap = new Map(exam.questions.map((q) => [q.id, q]));
        const nowIso = new Date(nowMs).toISOString();

        for (const [qId, rawAns] of Object.entries(incoming)) {
          const q = validQuestionMap.get(qId);
          if (!q || !rawAns || typeof rawAns !== 'object') continue;
          const ansObj = rawAns as Record<string, unknown>;
          const record: ExamAnswerRecord = {
            questionId: qId,
            selectedOptionIndex:
              typeof ansObj.selectedOptionIndex === 'number' && Number.isInteger(ansObj.selectedOptionIndex)
                ? ansObj.selectedOptionIndex
                : undefined,
            selectedOptionIndices: Array.isArray(ansObj.selectedOptionIndices)
              ? ansObj.selectedOptionIndices.filter((n): n is number => Number.isInteger(n))
              : undefined,
            textAnswer:
              typeof ansObj.textAnswer === 'string'
                ? ansObj.textAnswer.slice(0, 10000)
                : undefined,
            savedAt: nowIso,
            gradingStatus: 'unanswered',
            maxPoints: q.points,
          };
          attempt.answers[qId] = record;
        }

        attempt.updatedAt = nowIso;
        teacherStore.saveExamAttempt(attempt);

        res.json({
          ok: true,
          savedAt: nowIso,
          serverNow: nowIso,
          remainingSeconds: attempt.serverDeadlineAt
            ? Math.max(0, Math.floor((new Date(attempt.serverDeadlineAt).getTime() - nowMs) / 1000))
            : null,
        });
      } catch (err) {
        console.error('[2i-exams] autosave error:', err);
        res.status(500).json({ message: 'Erreur lors de la sauvegarde automatique.' });
      }
    },
  );

  // Submit exam (handles manual submit & auto-submit on timeout without permitting extra late edits)
  router.post(
    '/exams/attempts/:attemptId/submit',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const attempt = teacherStore.getExamAttemptById(req.params.attemptId);
        if (!attempt) {
          res.status(404).json({ message: 'Copie introuvable.' });
          return;
        }
        if (attempt.studentId !== req.user!.id) {
          res.status(403).json({
            code: 'FORBIDDEN_NOT_OWNER',
            message: 'Tu ne peux soumettre que ta propre copie.',
          });
          return;
        }
        const exam = teacherStore.getExamById(attempt.examId);
        if (!exam) {
          res.status(404).json({ message: 'Examen associé introuvable.' });
          return;
        }

        const nowMs = Date.now();
        if (attempt.status !== 'in_progress') {
          res.json(sanitizeAttemptForStudent(exam, attempt, nowMs));
          return;
        }

        const timedOut = isAttemptTimedOut(attempt, nowMs, 5000);
        const body = (req.body ?? {}) as Record<string, unknown>;

        // Only merge final payload answers if submitted within server deadline (+5s grace)
        if (!timedOut && body.answers && typeof body.answers === 'object') {
          const validQuestionMap = new Map(exam.questions.map((q) => [q.id, q]));
          const nowIso = new Date(nowMs).toISOString();
          for (const [qId, rawAns] of Object.entries(body.answers as Record<string, unknown>)) {
            const q = validQuestionMap.get(qId);
            if (!q || !rawAns || typeof rawAns !== 'object') continue;
            const ansObj = rawAns as Record<string, unknown>;
            attempt.answers[qId] = {
              questionId: qId,
              selectedOptionIndex:
                typeof ansObj.selectedOptionIndex === 'number' &&
                Number.isInteger(ansObj.selectedOptionIndex)
                  ? ansObj.selectedOptionIndex
                  : undefined,
              selectedOptionIndices: Array.isArray(ansObj.selectedOptionIndices)
                ? ansObj.selectedOptionIndices.filter((n): n is number => Number.isInteger(n))
                : undefined,
              textAnswer:
                typeof ansObj.textAnswer === 'string'
                  ? ansObj.textAnswer.slice(0, 10000)
                  : undefined,
              savedAt: nowIso,
              gradingStatus: 'unanswered',
              maxPoints: q.points,
            };
          }
        }

        const graded = await gradeExamAttempt(exam, attempt, {
          autoSubmitted: body.autoSubmitted === true || timedOut,
          timedOut,
        });
        teacherStore.saveExamAttempt(graded);

        res.json(sanitizeAttemptForStudent(exam, graded, nowMs));
      } catch (err) {
        console.error('[2i-exams] submit error:', err);
        res.status(500).json({ message: 'Erreur lors de la soumission de l’examen.' });
      }
    },
  );

  // Student personal exam results & dashboard
  router.get(
    '/exams/results',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        res.setHeader('Cache-Control', 'no-store');
        const nowMs = Date.now();
        const myAttempts = teacherStore.listExamAttempts({ studentId: req.user!.id });
        const completed = [];

        for (const att of myAttempts) {
          const exam = teacherStore.getExamById(att.examId);
          if (!exam) continue;
          let current = att;
          if (current.status === 'in_progress' && isAttemptTimedOut(current, nowMs)) {
            current = await gradeExamAttempt(exam, current, {
              autoSubmitted: true,
              timedOut: true,
            });
            teacherStore.saveExamAttempt(current);
          }
          if (current.status !== 'in_progress') {
            completed.push(sanitizeAttemptForStudent(exam, current, nowMs));
          }
        }

        const avgPct =
          completed.length > 0
            ? Math.round(
                (completed.reduce((acc, c) => acc + c.attempt.percentage, 0) /
                  completed.length) *
                  10,
              ) / 10
            : 0;
        const bestPct =
          completed.length > 0
            ? Math.max(...completed.map((c) => c.attempt.percentage))
            : 0;

        // Aggregate chapter mastery across all completed exams
        const chapterAgg = new Map<
          string,
          { chapter: string; pointsEarned: number; pointsMax: number; pending: boolean }
        >();
        for (const item of completed) {
          for (const ch of item.attempt.chapterBreakdown) {
            const b = chapterAgg.get(ch.chapter) ?? {
              chapter: ch.chapter,
              pointsEarned: 0,
              pointsMax: 0,
              pending: false,
            };
            b.pointsEarned += ch.pointsEarned;
            b.pointsMax += ch.pointsMax;
            if (ch.status === 'pending_manual') b.pending = true;
            chapterAgg.set(ch.chapter, b);
          }
        }

        const chaptersSummary = Array.from(chapterAgg.values()).map((c) => {
          const pct = c.pointsMax > 0 ? Math.round((c.pointsEarned / c.pointsMax) * 1000) / 10 : 0;
          return {
            chapter: c.chapter,
            pointsEarned: roundScore(c.pointsEarned),
            pointsMax: roundScore(c.pointsMax),
            percentage: pct,
            status: c.pending ? 'pending_manual' : pct >= 70 ? 'mastered' : 'to_review',
          };
        });

        res.json({
          stats: {
            totalCompleted: completed.length,
            personalCount: completed.filter((c) => c.exam.mode === 'personal').length,
            officialCount: completed.filter((c) => c.exam.mode === 'official').length,
            pendingManualCount: completed.filter((c) => c.attempt.pendingManualCount > 0).length,
            averagePercentage: avgPct,
            bestPercentage: bestPct,
          },
          masteredChapters: chaptersSummary.filter((c) => c.status === 'mastered'),
          chaptersToReview: chaptersSummary.filter((c) => c.status === 'to_review'),
          results: completed,
        });
      } catch (err) {
        console.error('[2i-exams] results error:', err);
        res.status(500).json({ message: 'Impossible de charger tes résultats d’examens.' });
      }
    },
  );

  // Student chronological exam history
  router.get(
    '/exams/history',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        res.setHeader('Cache-Control', 'no-store');
        const nowMs = Date.now();
        const myAttempts = teacherStore.listExamAttempts({ studentId: req.user!.id });
        const entries = [];
        for (const att of myAttempts) {
          const exam = teacherStore.getExamById(att.examId);
          if (!exam) continue;
          let current = att;
          if (current.status === 'in_progress' && isAttemptTimedOut(current, nowMs)) {
            current = await gradeExamAttempt(exam, current, {
              autoSubmitted: true,
              timedOut: true,
            });
            teacherStore.saveExamAttempt(current);
          }
          entries.push({
            attemptId: current.id,
            examId: exam.id,
            examTitle: exam.title,
            mode: exam.mode,
            domainId: exam.domainId,
            domainName: exam.domainName,
            chapters: exam.chapters,
            attemptNumber: current.attemptNumber,
            status: current.status,
            startedAt: current.startedAt,
            submittedAt: current.submittedAt,
            autoSubmitted: Boolean(current.autoSubmitted),
            scoreEarned: current.scoreEarned,
            scoreMax: current.scoreMax,
            percentage: current.percentage,
            pendingManualCount: current.pendingManualCount,
            exposeExpectedAnswers: shouldExposeExpectedAnswers(exam, current.status, nowMs),
          });
        }
        res.json({ history: entries });
      } catch {
        res.status(500).json({ message: 'Impossible de charger ton historique d’examens.' });
      }
    },
  );

  // Optional privacy-respecting exam leaderboard
  router.get(
    '/exams/:examId/leaderboard',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const exam = teacherStore.getExamById(req.params.examId);
      if (!exam) {
        res.status(404).json({ message: 'Examen introuvable.' });
        return;
      }
      if (!canStudentAccessExamByClassScope(exam, req.user!)) {
        res.status(403).json({
          code: 'FORBIDDEN_CLASS_EXAM',
          message: 'Classement réservé aux membres autorisés.',
        });
        return;
      }
      if (!exam.leaderboardEnabled) {
        res.status(403).json({
          code: 'LEADERBOARD_DISABLED',
          message: 'Le classement est désactivé pour cet examen.',
        });
        return;
      }
      const attempts = teacherStore.listExamAttempts({ examId: exam.id });
      res.json({
        examId: exam.id,
        examTitle: exam.title,
        leaderboard: buildExamLeaderboard(exam, attempts, req.user!.id),
      });
    },
  );

  // =========================================================================
  // TEACHER & ADMIN EXAM MANAGEMENT + GRADING QUEUE
  // =========================================================================

  router.get(
    '/teacher/exams',
    requireAuth,
    requireTeacherOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const allExams = teacherStore.listExams().filter((exam) => {
        if (exam.ownerStudentId && user.role !== 'admin_principal') return false;
        return canTeacherManageExam(user, exam);
      });

      const enriched = allExams.map((exam) => {
        const attempts = teacherStore.listExamAttempts({ examId: exam.id });
        const completed = attempts.filter((a) => a.status !== 'in_progress');
        const pendingManualCopies = completed.filter((a) => a.pendingManualCount > 0).length;
        const avgPct =
          completed.length > 0
            ? Math.round(
                (completed.reduce((sum, a) => sum + a.percentage, 0) / completed.length) * 10,
              ) / 10
            : 0;
        const { accessCodeHash: _hidden, ...safeExam } = exam;
        return {
          ...safeExam,
          effectiveStatus: getEffectiveExamStatus(exam),
          participantsCount: new Set(attempts.map((a) => a.studentId)).size,
          submissionsCount: completed.length,
          pendingManualCopies,
          averagePercentage: avgPct,
        };
      });

      const bankQuestions = teacherStore
        .listExamQuestionsBank()
        .filter((q) => user.role === 'admin_principal' || q.authorId === user.id || user.domainIds.includes(q.domainId));

      res.json({ exams: enriched, bankQuestions });
    },
  );

  router.post(
    '/teacher/exams',
    requireAuth,
    requireTeacherOrAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = req.user!;
        const body = (req.body ?? {}) as Record<string, unknown>;
        const mode = body.mode === 'personal' ? 'personal' : 'official';
        const title = typeof body.title === 'string' ? body.title.trim().slice(0, 180) : '';
        const description =
          typeof body.description === 'string' ? body.description.trim().slice(0, 2000) : '';
        const instructions =
          typeof body.instructions === 'string'
            ? body.instructions.trim().slice(0, 3000)
            : 'Lis attentivement chaque énoncé avant de répondre.';
        const domainId = typeof body.domainId === 'string' ? body.domainId.trim() : '';

        if (!title || !domainId) {
          res.status(400).json({ message: 'Le titre et le domaine sont obligatoires.' });
          return;
        }
        if (user.role !== 'admin_principal' && !user.domainIds.includes(domainId)) {
          res.status(403).json({
            code: 'FORBIDDEN_DOMAIN',
            message: 'Tu n’es pas rattaché à ce domaine.',
          });
          return;
        }

        const domains = await knowledgeRepository.listDomains();
        const domain = domains.find((d) => d.id === domainId && d.active !== false);
        if (!domain) {
          res.status(400).json({ message: 'Domaine invalide ou inactif.' });
          return;
        }

        const chapters = Array.isArray(body.chapters)
          ? body.chapters.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
          : [];
        const questions = sanitizeQuestionInput(
          body.questions,
          domainId,
          user,
          chapters[0] ?? 'Chapitre général',
        );
        const totalPoints = roundScore(questions.reduce((acc, q) => acc + q.points, 0));

        const rawDuration =
          body.durationMinutes === null || body.durationMinutes === undefined
            ? null
            : Number(body.durationMinutes);
        const durationMinutes =
          rawDuration !== null && Number.isFinite(rawDuration) && rawDuration > 0
            ? Math.min(360, Math.floor(rawDuration))
            : null;

        const maxAttemptsRaw = Number(body.maxAttempts);
        const maxAttempts =
          Number.isFinite(maxAttemptsRaw) && maxAttemptsRaw >= 1
            ? Math.min(99, Math.floor(maxAttemptsRaw))
            : mode === 'official'
              ? 1
              : 10;

        const passingScorePctRaw = Number(body.passingScorePct);
        const passingScorePct =
          Number.isFinite(passingScorePctRaw) && passingScorePctRaw >= 0 && passingScorePctRaw <= 100
            ? passingScorePctRaw
            : 50;

        const rawAccessCode =
          typeof body.accessCode === 'string' ? body.accessCode.trim() : '';
        const hasAccessCode = rawAccessCode.length > 0;
        const accessCodeHash = hasAccessCode ? hashExamAccessCode(rawAccessCode) : undefined;

        const requestedStatus = typeof body.status === 'string' ? body.status : 'draft';
        const status =
          requestedStatus === 'published' || requestedStatus === 'scheduled'
            ? questions.length > 0
              ? requestedStatus
              : 'draft'
            : 'draft';

        const targeting =
          mode === 'official'
            ? resolveExamTargeting(body, user)
            : {
                ok: true as const,
                visibilityScope: 'public' as const,
                classId: undefined,
                className: undefined,
                groupId: undefined,
                groupName: undefined,
                allowedStudentIds: undefined,
              };
        if (!targeting.ok) {
          res.status(targeting.status).json({ message: targeting.message });
          return;
        }

        const nowIso = new Date().toISOString();
        const exam: ExamDefinition = {
          id: genId('exm'),
          mode,
          title,
          description,
          instructions,
          domainId: domain.id,
          domainName: domain.name,
          chapters,
          durationMinutes,
          startAt:
            typeof body.startAt === 'string' && body.startAt.trim() ? body.startAt.trim() : undefined,
          endAt:
            typeof body.endAt === 'string' && body.endAt.trim() ? body.endAt.trim() : undefined,
          maxAttempts,
          totalPoints,
          passingScorePct,
          accessCodeHash,
          hasAccessCode,
          hideExpectedAnswersUntilClose:
            typeof body.hideExpectedAnswersUntilClose === 'boolean'
              ? body.hideExpectedAnswersUntilClose
              : mode === 'official',
          leaderboardEnabled: body.leaderboardEnabled === true,
          status,
          authorId: user.id,
          authorName: user.fullName,
          visibilityScope: targeting.visibilityScope,
          classId: targeting.classId,
          className: targeting.className,
          groupId: targeting.groupId,
          groupName: targeting.groupName,
          allowedStudentIds: targeting.allowedStudentIds,
          questions,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        teacherStore.saveExam(exam);
        teacherStore.addAuditLog({
          actorId: user.id,
          actorName: user.fullName,
          actorRole: user.role,
          action: 'exam_created',
          targetType: 'exam',
          targetId: exam.id,
          targetLabel: exam.title,
          details: `Mode : ${exam.mode} · Domaine : ${exam.domainName} · Questions : ${exam.questions.length}.`,
        });

        const { accessCodeHash: _hidden, ...safeExam } = exam;
        res.status(201).json({ exam: safeExam });
      } catch (err) {
        console.error('[2i-exams] teacher create error:', err);
        res.status(500).json({ message: 'Erreur lors de la création de l’examen.' });
      }
    },
  );

  router.get(
    '/teacher/exams/:examId',
    requireAuth,
    requireTeacherOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const exam = teacherStore.getExamById(req.params.examId);
      if (!exam) {
        res.status(404).json({ message: 'Examen introuvable.' });
        return;
      }
      if (!canTeacherManageExam(req.user!, exam)) {
        res.status(403).json({ code: 'FORBIDDEN_NOT_OWNER', message: 'Accès non autorisé.' });
        return;
      }
      const { accessCodeHash: _hidden, ...safeExam } = exam;
      res.json({ exam: { ...safeExam, effectiveStatus: getEffectiveExamStatus(exam) } });
    },
  );

  router.put(
    '/teacher/exams/:examId',
    requireAuth,
    requireTeacherOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const exam = teacherStore.getExamById(req.params.examId);
      if (!exam) {
        res.status(404).json({ message: 'Examen introuvable.' });
        return;
      }
      if (!canTeacherManageExam(req.user!, exam)) {
        res.status(403).json({ code: 'FORBIDDEN_NOT_OWNER', message: 'Tu ne peux modifier que tes examens.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      if (typeof body.title === 'string' && body.title.trim()) {
        exam.title = body.title.trim().slice(0, 180);
      }
      if (typeof body.description === 'string') {
        exam.description = body.description.trim().slice(0, 2000);
      }
      if (typeof body.instructions === 'string') {
        exam.instructions = body.instructions.trim().slice(0, 3000);
      }
      if (Array.isArray(body.chapters)) {
        exam.chapters = body.chapters.filter(
          (c): c is string => typeof c === 'string' && c.trim().length > 0,
        );
      }
      if (body.durationMinutes === null) {
        exam.durationMinutes = null;
      } else if (typeof body.durationMinutes === 'number' && Number.isFinite(body.durationMinutes)) {
        exam.durationMinutes = body.durationMinutes > 0 ? Math.min(360, Math.floor(body.durationMinutes)) : null;
      }
      if (typeof body.startAt === 'string') exam.startAt = body.startAt.trim() || undefined;
      if (typeof body.endAt === 'string') exam.endAt = body.endAt.trim() || undefined;
      if (typeof body.maxAttempts === 'number' && body.maxAttempts >= 1) {
        exam.maxAttempts = Math.min(99, Math.floor(body.maxAttempts));
      }
      if (typeof body.passingScorePct === 'number') {
        exam.passingScorePct = Math.max(0, Math.min(100, body.passingScorePct));
      }
      if (typeof body.hideExpectedAnswersUntilClose === 'boolean') {
        exam.hideExpectedAnswersUntilClose = body.hideExpectedAnswersUntilClose;
      }
      if (typeof body.leaderboardEnabled === 'boolean') {
        exam.leaderboardEnabled = body.leaderboardEnabled;
      }
      if (body.clearAccessCode === true) {
        exam.hasAccessCode = false;
        exam.accessCodeHash = undefined;
      } else if (typeof body.accessCode === 'string' && body.accessCode.trim()) {
        exam.hasAccessCode = true;
        exam.accessCodeHash = hashExamAccessCode(body.accessCode.trim());
      }
      if (Array.isArray(body.questions)) {
        exam.questions = sanitizeQuestionInput(
          body.questions,
          exam.domainId,
          req.user!,
          exam.chapters[0] ?? 'Chapitre général',
        );
        exam.totalPoints = roundScore(
          exam.questions.reduce((acc, q) => acc + q.points, 0),
        );
      }
      if (
        exam.mode === 'official' &&
        (body.visibilityScope !== undefined ||
          body.classId !== undefined ||
          body.groupId !== undefined ||
          body.allowedStudentIds !== undefined)
      ) {
        const targeting = resolveExamTargeting(body, req.user!, exam);
        if (!targeting.ok) {
          res.status(targeting.status).json({ message: targeting.message });
          return;
        }
        exam.visibilityScope = targeting.visibilityScope;
        exam.classId = targeting.classId;
        exam.className = targeting.className;
        exam.groupId = targeting.groupId;
        exam.groupName = targeting.groupName;
        exam.allowedStudentIds = targeting.allowedStudentIds;
      }
      exam.updatedAt = new Date().toISOString();
      teacherStore.saveExam(exam);

      const { accessCodeHash: _hidden, ...safeExam } = exam;
      res.json({ exam: safeExam });
    },
  );

  // Teacher AI-assisted grounded question generation strictly from published knowledge
  router.post(
    '/teacher/exams/:examId/generate-questions',
    requireAuth,
    requireTeacherOrAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const exam = teacherStore.getExamById(req.params.examId);
      if (!exam) {
        res.status(404).json({ message: 'Examen introuvable.' });
        return;
      }
      if (!canTeacherManageExam(req.user!, exam)) {
        res.status(403).json({ code: 'FORBIDDEN_NOT_OWNER', message: 'Accès non autorisé.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const count = Math.min(15, Math.max(1, Number(body.count) || 3));
      const questionTypes = Array.isArray(body.questionTypes)
        ? body.questionTypes.filter((t): t is ExamQuestionType =>
            ALLOWED_QUESTION_TYPES.has(t as ExamQuestionType),
          )
        : (['qcm_single', 'open', 'calculation'] as ExamQuestionType[]);

      const generated = await generateGroundedExamQuestions({
        domainId: exam.domainId,
        chapters: Array.isArray(body.chapters) ? (body.chapters as string[]) : exam.chapters,
        questionTypes,
        count,
        actor: req.user!,
      });

      if (!generated.ok) {
        res.status(400).json({ message: generated.reason || 'Impossible de générer des questions.' });
        return;
      }

      if (body.append === true) {
        const startOrder = exam.questions.length;
        const appended = generated.questions.map((q, idx) => ({
          ...q,
          order: startOrder + idx + 1,
        }));
        exam.questions = [...exam.questions, ...appended];
        exam.totalPoints = roundScore(exam.questions.reduce((acc, q) => acc + q.points, 0));
        exam.updatedAt = new Date().toISOString();
        teacherStore.saveExam(exam);
      }

      res.json({ generatedQuestions: generated.questions, totalPoints: exam.totalPoints });
    },
  );

  router.post(
    '/teacher/exams/:examId/publish',
    requireAuth,
    requireTeacherOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const exam = teacherStore.getExamById(req.params.examId);
      if (!exam) {
        res.status(404).json({ message: 'Examen introuvable.' });
        return;
      }
      if (!canTeacherManageExam(req.user!, exam)) {
        res.status(403).json({ code: 'FORBIDDEN_NOT_OWNER', message: 'Accès non autorisé.' });
        return;
      }
      if (exam.questions.length === 0) {
        res.status(400).json({ message: 'Ajoute au moins une question avant de publier cet examen.' });
        return;
      }

      const pendingCustom = exam.questions.filter(
        (q) => q.validationStatus === 'pending' || q.validationStatus === 'rejected',
      );
      if (pendingCustom.length > 0 && req.user!.role !== 'admin_principal') {
        res.status(400).json({
          code: 'QUESTIONS_PENDING_VALIDATION',
          message: 'Certaines questions personnalisées attendent encore la validation de l’administrateur.',
        });
        return;
      }

      // If admin publishes directly, validate pending questions as published
      if (req.user!.role === 'admin_principal') {
        const nowIso = new Date().toISOString();
        exam.questions = exam.questions.map((q) => ({
          ...q,
          validationStatus: 'published',
          validatedBy: q.validatedBy ?? req.user!.fullName,
          validatedAt: q.validatedAt ?? nowIso,
        }));
      }

      exam.status =
        exam.startAt && new Date(exam.startAt).getTime() > Date.now()
          ? 'scheduled'
          : 'published';
      exam.totalPoints = roundScore(exam.questions.reduce((acc, q) => acc + q.points, 0));
      exam.updatedAt = new Date().toISOString();
      teacherStore.saveExam(exam);

      teacherStore.addAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        action: 'exam_published',
        targetType: 'exam',
        targetId: exam.id,
        targetLabel: exam.title,
        details: `Statut : ${exam.status} (${exam.questions.length} questions, ${exam.totalPoints} pts).`,
      });

      const { accessCodeHash: _hidden, ...safeExam } = exam;
      res.json({ exam: { ...safeExam, effectiveStatus: getEffectiveExamStatus(exam) } });
    },
  );

  router.post(
    '/teacher/exams/:examId/close',
    requireAuth,
    requireTeacherOrAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const exam = teacherStore.getExamById(req.params.examId);
      if (!exam) {
        res.status(404).json({ message: 'Examen introuvable.' });
        return;
      }
      if (!canTeacherManageExam(req.user!, exam)) {
        res.status(403).json({ code: 'FORBIDDEN_NOT_OWNER', message: 'Accès non autorisé.' });
        return;
      }

      exam.status = 'closed';
      exam.updatedAt = new Date().toISOString();
      teacherStore.saveExam(exam);

      // Finalize any still-open in-progress attempts automatically upon closure
      const attempts = teacherStore.listExamAttempts({ examId: exam.id });
      for (const att of attempts) {
        if (att.status === 'in_progress') {
          const graded = await gradeExamAttempt(exam, att, {
            autoSubmitted: true,
            timedOut: true,
          });
          teacherStore.saveExamAttempt(graded);
        }
      }

      teacherStore.addAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        action: 'exam_closed',
        targetType: 'exam',
        targetId: exam.id,
        targetLabel: exam.title,
      });

      const { accessCodeHash: _hidden, ...safeExam } = exam;
      res.json({ exam: { ...safeExam, effectiveStatus: 'closed' } });
    },
  );

  // Teacher custom question bank submission + Admin validation
  router.get(
    '/teacher/exam-questions',
    requireAuth,
    requireTeacherOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const questions = teacherStore
        .listExamQuestionsBank()
        .filter((q) => user.role === 'admin_principal' || q.authorId === user.id || user.domainIds.includes(q.domainId));
      res.json({ questions });
    },
  );

  router.post(
    '/teacher/exam-questions',
    requireAuth,
    requireTeacherOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const domainId = typeof body.domainId === 'string' ? body.domainId.trim() : '';
      if (!domainId) {
        res.status(400).json({ message: 'Domaine requis.' });
        return;
      }
      const [built] = sanitizeQuestionInput([body], domainId, req.user!, 'Chapitre général');
      if (!built) {
        res.status(400).json({ message: 'Énoncé de question invalide.' });
        return;
      }
      if (req.user!.role !== 'admin_principal') {
        built.validationStatus = body.submitForValidation === true ? 'pending' : 'draft';
      }
      teacherStore.upsertBankQuestion(built);
      res.status(201).json({ question: built });
    },
  );

  router.post(
    '/teacher/exam-questions/:questionId/validate',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const question = teacherStore.getBankQuestionById(req.params.questionId);
      if (!question) {
        res.status(404).json({ message: 'Question introuvable.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const action = body.action === 'reject' ? 'reject' : 'publish';
      const nowIso = new Date().toISOString();
      question.validationStatus = action === 'publish' ? 'published' : 'rejected';
      question.rejectionReason =
        action === 'reject'
          ? (typeof body.rejectionReason === 'string' && body.rejectionReason.trim()) ||
            'Révision demandée.'
          : undefined;
      if (action === 'publish') {
        question.validatedBy = req.user!.fullName;
        question.validatedAt = nowIso;
      }
      question.updatedAt = nowIso;
      teacherStore.upsertBankQuestion(question);
      res.json({ question });
    },
  );

  // Inspect participants, submissions & pending manual grading queue
  router.get(
    '/teacher/exams/:examId/submissions',
    requireAuth,
    requireTeacherOrAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const exam = teacherStore.getExamById(req.params.examId);
      if (!exam) {
        res.status(404).json({ message: 'Examen introuvable.' });
        return;
      }
      if (!canTeacherManageExam(req.user!, exam)) {
        res.status(403).json({ code: 'FORBIDDEN_NOT_OWNER', message: 'Accès non autorisé.' });
        return;
      }

      await finalizeTimedOutAttemptsForExam(exam);
      const attempts = teacherStore.listExamAttempts({ examId: exam.id });
      const completed = attempts.filter((a) => a.status !== 'in_progress');
      const percentages = completed.map((a) => a.percentage);

      const stats = {
        participantsCount: new Set(attempts.map((a) => a.studentId)).size,
        submissionsCount: completed.length,
        inProgressCount: attempts.filter((a) => a.status === 'in_progress').length,
        pendingManualCount: completed.filter((a) => a.pendingManualCount > 0).length,
        averagePercentage:
          percentages.length > 0
            ? Math.round((percentages.reduce((a, b) => a + b, 0) / percentages.length) * 10) / 10
            : 0,
        minPercentage: percentages.length > 0 ? Math.min(...percentages) : 0,
        maxPercentage: percentages.length > 0 ? Math.max(...percentages) : 0,
        passedCount: completed.filter((a) => a.percentage >= exam.passingScorePct).length,
        passRate:
          completed.length > 0
            ? Math.round(
                (completed.filter((a) => a.percentage >= exam.passingScorePct).length /
                  completed.length) *
                  1000,
              ) / 10
            : 0,
      };

      const { accessCodeHash: _hidden, ...safeExam } = exam;
      res.json({ exam: safeExam, attempts, stats });
    },
  );

  // Manual teacher grading of pending/open/complex answers
  router.post(
    '/teacher/exams/attempts/:attemptId/grade',
    requireAuth,
    requireTeacherOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const attempt = teacherStore.getExamAttemptById(req.params.attemptId);
      if (!attempt) {
        res.status(404).json({ message: 'Copie introuvable.' });
        return;
      }
      const exam = teacherStore.getExamById(attempt.examId);
      if (!exam) {
        res.status(404).json({ message: 'Examen associé introuvable.' });
        return;
      }
      if (!canTeacherManageExam(req.user!, exam)) {
        res.status(403).json({ code: 'FORBIDDEN_NOT_OWNER', message: 'Accès non autorisé pour corriger cette copie.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawGrades = Array.isArray(body.grades) ? body.grades : [];
      if (rawGrades.length === 0) {
        res.status(400).json({ message: 'Aucune note transmise.' });
        return;
      }

      const questionMap = new Map(exam.questions.map((q) => [q.id, q]));
      const nowIso = new Date().toISOString();

      for (const item of rawGrades) {
        if (!item || typeof item !== 'object') continue;
        const g = item as Record<string, unknown>;
        const qId = typeof g.questionId === 'string' ? g.questionId.trim() : '';
        const q = questionMap.get(qId);
        if (!q) continue;

        const maxPts = q.points > 0 ? q.points : 1;
        const ptsRaw = Number(g.pointsEarned);
        if (!Number.isFinite(ptsRaw)) continue;
        const pointsEarned = Math.max(0, Math.min(maxPts, roundScore(ptsRaw)));

        const verdict: ExamAnswerRecord['verdict'] =
          g.verdict === 'correct' || g.verdict === 'partial' || g.verdict === 'incorrect'
            ? g.verdict
            : pointsEarned >= maxPts
              ? 'correct'
              : pointsEarned > 0
                ? 'partial'
                : 'incorrect';

        const prev = attempt.answers[qId] ?? {
          questionId: qId,
          savedAt: nowIso,
          gradingStatus: 'pending_manual' as const,
          maxPoints: maxPts,
        };

        attempt.answers[qId] = {
          ...prev,
          gradingStatus: 'manually_graded',
          verdict,
          pointsEarned,
          maxPoints: maxPts,
          feedback:
            typeof g.feedback === 'string' && g.feedback.trim()
              ? g.feedback.trim().slice(0, 2000)
              : prev.feedback || q.explanation,
          manualGraderId: req.user!.id,
          manualGraderName: req.user!.fullName,
          manualGradedAt: nowIso,
        };
      }

      if (attempt.status === 'in_progress') {
        attempt.status = 'submitted';
        attempt.submittedAt = attempt.submittedAt ?? nowIso;
      }

      const updated = recomputeAttemptSummary(exam, attempt);
      teacherStore.saveExamAttempt(updated);

      teacherStore.addAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        action: 'exam_attempt_graded',
        targetType: 'exam',
        targetId: updated.id,
        targetLabel: `${exam.title} — ${updated.studentName}`,
        details: `Score mis à jour : ${updated.scoreEarned}/${updated.scoreMax} (${updated.percentage}%).`,
      });

      res.json({ attempt: updated });
    },
  );

  // Export exam results (CSV or JSON)
  router.get(
    '/teacher/exams/:examId/export',
    requireAuth,
    requireTeacherOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const exam = teacherStore.getExamById(req.params.examId);
      if (!exam) {
        res.status(404).json({ message: 'Examen introuvable.' });
        return;
      }
      if (!canTeacherManageExam(req.user!, exam)) {
        res.status(403).json({ code: 'FORBIDDEN_NOT_OWNER', message: 'Accès non autorisé.' });
        return;
      }

      const format = req.query.format === 'json' ? 'json' : 'csv';
      const attempts = teacherStore.listExamAttempts({ examId: exam.id });

      if (format === 'json') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="resultats-${exam.id}.json"`,
        );
        res.send(
          JSON.stringify(
            {
              examId: exam.id,
              title: exam.title,
              domainName: exam.domainName,
              totalPoints: exam.totalPoints,
              exportedAt: new Date().toISOString(),
              attempts,
            },
            null,
            2,
          ),
        );
        return;
      }

      const escapeCsv = (val: unknown) => {
        const s = String(val ?? '');
        if (s.includes(';') || s.includes('"') || s.includes('\n')) {
          return `"${s.replace(/"/g, '""')}"`;
        }
        return s;
      };

      const headers = [
        'Copie ID',
        'Étudiant',
        'Tentative',
        'Statut',
        'Score',
        'Barème',
        'Pourcentage (%)',
        'Bonnes réponses',
        'Partielles',
        'Erreurs',
        'En attente correction',
        'Soumis le',
      ];
      const rows = attempts.map((a) =>
        [
          a.id,
          a.studentName,
          a.attemptNumber,
          a.status,
          a.scoreEarned,
          a.scoreMax,
          a.percentage,
          a.correctCount,
          a.partialCount,
          a.incorrectCount,
          a.pendingManualCount,
          a.submittedAt ?? a.updatedAt,
        ]
          .map(escapeCsv)
          .join(';'),
      );

      const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="resultats-${exam.id}.csv"`,
      );
      res.send(csvContent);
    },
  );

  return router;
}
