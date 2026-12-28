import express, { type Response } from 'express';
import { createAuthMiddleware, type AuthenticatedRequest } from '../teacher/auth.ts';
import { teacherStore } from '../teacher/store.ts';
import type {
  GeneratedLearningQuestion,
  LearningDifficulty,
  LearningExerciseType,
  StudentQuizSession,
} from '../teacher/types.ts';
import {
  answerRevisionQuestion,
  buildLearningSourceDetail,
  evaluateStudentAnswer,
  generateLearningQuestions,
  getPublishedLearningCatalog,
} from './learningEngine.ts';
import { centralSearchIndex, isItemPublished } from './searchIndex.ts';
import { knowledgeRepository } from './storageAdapters.ts';

const ALLOWED_EXERCISE_TYPES = new Set<LearningExerciseType>([
  'qcm',
  'open',
  'application',
  'calculation',
  'case_study',
]);

const ALLOWED_DIFFICULTIES = new Set<LearningDifficulty>(['facile', 'moyen', 'difficile']);

interface PendingExerciseEntry {
  studentId: string;
  question: GeneratedLearningQuestion;
  createdAt: number;
}

const pendingExercises = new Map<string, PendingExerciseEntry>();

function prunePendingExercises(): void {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const [key, entry] of pendingExercises.entries()) {
    if (entry.createdAt < cutoff) pendingExercises.delete(key);
  }
  if (pendingExercises.size > 500) {
    const oldestKeys = Array.from(pendingExercises.keys()).slice(0, pendingExercises.size - 500);
    for (const k of oldestKeys) pendingExercises.delete(k);
  }
}

function sanitizeQuestionForStudent(q: GeneratedLearningQuestion) {
  return {
    id: q.id,
    exerciseType: q.exerciseType,
    difficulty: q.difficulty,
    domainId: q.domainId,
    domainName: q.domainName,
    chapter: q.chapter,
    question: q.question,
    options: q.options,
    hint: q.hint,
    sourceKnowledgeIds: q.sourceKnowledgeIds,
    sources: q.sources,
  };
}

function sanitizeQuizSessionForStudent(session: StudentQuizSession) {
  return {
    id: session.id,
    domainId: session.domainId,
    domainName: session.domainName,
    chapter: session.chapter,
    difficulty: session.difficulty,
    difficultySupported: session.difficultySupported,
    totalQuestions: session.totalQuestions,
    answeredCount: session.answeredCount,
    correctCount: session.correctCount,
    partialCount: session.partialCount,
    incorrectCount: session.incorrectCount,
    unverifiableCount: session.unverifiableCount,
    status: session.status,
    currentIndex: session.currentIndex,
    currentQuestion:
      session.status === 'in_progress' && session.questions[session.currentIndex]
        ? sanitizeQuestionForStudent(session.questions[session.currentIndex])
        : null,
    createdAt: session.createdAt,
    completedAt: session.completedAt,
  };
}

export function createLearningRouter() {
  const router = express.Router();
  const { requireAuth } = createAuthMiddleware((tokenHash) =>
    teacherStore.resolveUserByTokenHash(tokenHash),
  );

  // Public read-only catalog of strictly published domains, chapters & notions
  router.get('/learn/catalog', async (_req, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const catalog = await getPublishedLearningCatalog();
      res.json(catalog);
    } catch {
      res.status(500).json({ message: 'Impossible de charger le catalogue pédagogique.' });
    }
  });

  // Complementary question in Mode Révision (strictly grounded in published library)
  router.post('/learn/revision/ask', async (req, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const knowledgeId = typeof body.knowledgeId === 'string' ? body.knowledgeId.trim() : '';
      const question = typeof body.question === 'string' ? body.question.trim().slice(0, 1200) : '';

      if (!knowledgeId || !question) {
        res.status(400).json({ message: 'Sélectionne une notion et saisis ta question.' });
        return;
      }

      const activeDomains = (await knowledgeRepository.listDomains()).filter(
        (d) => d.active !== false,
      );
      const entry = centralSearchIndex.getEntry(knowledgeId);
      if (
        !entry ||
        !isItemPublished(entry.item) ||
        !activeDomains.some((d) => d.id === entry.item.domainId)
      ) {
        res.status(404).json({
          message: 'Cette notion n’est pas publiée ou son domaine est désactivé.',
        });
        return;
      }

      const result = await answerRevisionQuestion({ knowledgeId, question });
      res.json(result);
    } catch (err) {
      console.error('[2i-learn] revision/ask error:', err);
      res.status(500).json({
        message: 'Impossible de répondre à cette question pour le moment.',
      });
    }
  });

  // Record a completed revision on a published notion (authenticated, private to student)
  router.post(
    '/learn/revision/record',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const knowledgeId = typeof body.knowledgeId === 'string' ? body.knowledgeId.trim() : '';
        if (!knowledgeId) {
          res.status(400).json({ message: 'Identifiant de notion requis.' });
          return;
        }
        const domains = (await knowledgeRepository.listDomains()).filter(
          (d) => d.active !== false,
        );
        const entry = centralSearchIndex.getEntry(knowledgeId);
        if (
          !entry ||
          !isItemPublished(entry.item) ||
          !domains.some((d) => d.id === entry.item.domainId)
        ) {
          res.status(404).json({
            message: 'Seules les notions validées et publiées peuvent être enregistrées en révision.',
          });
          return;
        }

        const domainName =
          domains.find((d) => d.id === entry.item.domainId)?.name ?? entry.item.domainId;

        const record = teacherStore.recordStudentRevision(req.user!, {
          knowledgeId: entry.item.id,
          knowledgeCode: entry.item.code,
          knowledgeTitle: entry.item.title,
          domainId: entry.item.domainId,
          domainName,
          chapter: entry.item.chapter?.trim() || 'Chapitre général',
          sources: [buildLearningSourceDetail(entry.item)],
        });

        res.status(201).json({
          revision: record,
          dashboard: teacherStore.getStudentDashboardStats(req.user!.id),
        });
      } catch {
        res.status(500).json({ message: 'Impossible d’enregistrer la révision.' });
      }
    },
  );

  // Generate 1 standalone exercise strictly from published courses
  router.post(
    '/learn/exercises/generate',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const domainId = typeof body.domainId === 'string' ? body.domainId.trim() : '';
        const chapter =
          typeof body.chapter === 'string' && body.chapter.trim()
            ? body.chapter.trim().slice(0, 200)
            : undefined;
        const knowledgeId =
          typeof body.knowledgeId === 'string' && body.knowledgeId.trim()
            ? body.knowledgeId.trim()
            : undefined;
        const rawType = typeof body.exerciseType === 'string' ? body.exerciseType : 'qcm';
        const exerciseType: LearningExerciseType = ALLOWED_EXERCISE_TYPES.has(
          rawType as LearningExerciseType,
        )
          ? (rawType as LearningExerciseType)
          : 'qcm';

        if (!domainId) {
          res.status(400).json({ message: 'Sélectionne un domaine d’étude.' });
          return;
        }

        const generated = await generateLearningQuestions({
          domainId,
          chapter,
          knowledgeId,
          exerciseType,
          mixedQuiz: false,
          count: 1,
        });

        if (!generated.ok || generated.questions.length === 0) {
          res.status(400).json({
            code: 'INSUFFICIENT_PUBLISHED_KNOWLEDGE',
            message:
              generated.insufficientReason ||
              'Aucune connaissance publiée ne permet de générer cet exercice.',
          });
          return;
        }

        const q = generated.questions[0];
        prunePendingExercises();
        pendingExercises.set(q.id, {
          studentId: req.user!.id,
          question: q,
          createdAt: Date.now(),
        });

        res.status(201).json({
          question: sanitizeQuestionForStudent(q),
        });
      } catch (err) {
        console.error('[2i-learn] exercises/generate error:', err);
        res.status(500).json({
          message: 'Erreur lors de la préparation de l’exercice.',
        });
      }
    },
  );

  // Evaluate standalone exercise answer & persist private result
  router.post(
    '/learn/exercises/submit',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const questionId = typeof body.questionId === 'string' ? body.questionId.trim() : '';
        const studentAnswer =
          typeof body.studentAnswer === 'string' ? body.studentAnswer.trim().slice(0, 6000) : '';
        const selectedOptionIndex =
          typeof body.selectedOptionIndex === 'number' && Number.isInteger(body.selectedOptionIndex)
            ? body.selectedOptionIndex
            : undefined;

        const pending = pendingExercises.get(questionId);
        if (!pending) {
          res.status(404).json({
            message: 'Exercice expiré ou introuvable. Génère un nouvel exercice.',
          });
          return;
        }
        if (pending.studentId !== req.user!.id) {
          res.status(403).json({ message: 'Accès non autorisé à cet exercice.' });
          return;
        }

        const q = pending.question;
        const answerText =
          q.exerciseType === 'qcm' &&
          Array.isArray(q.options) &&
          typeof selectedOptionIndex === 'number' &&
          selectedOptionIndex >= 0 &&
          selectedOptionIndex < q.options.length
            ? q.options[selectedOptionIndex]
            : studentAnswer;

        const evaluation = await evaluateStudentAnswer({
          question: q,
          studentAnswer: answerText,
          selectedOptionIndex,
        });

        pendingExercises.delete(questionId);

        const attempt = teacherStore.recordStudentAttempt(req.user!, {
          mode: 'exercise',
          exerciseType: q.exerciseType,
          difficulty: q.difficulty,
          domainId: q.domainId,
          domainName: q.domainName,
          chapter: q.chapter,
          question: q.question,
          options: q.options,
          correctOptionIndex: q.correctOptionIndex,
          studentAnswer: answerText,
          selectedOptionIndex,
          expectedAnswer: evaluation.expectedAnswer,
          verdict: evaluation.verdict,
          explanation: evaluation.explanation,
          notionToReview: evaluation.notionToReview,
          sourceKnowledgeIds: q.sourceKnowledgeIds,
          sources: evaluation.sources,
        });

        res.json({
          attempt,
          dashboard: teacherStore.getStudentDashboardStats(req.user!.id),
        });
      } catch (err) {
        console.error('[2i-learn] exercises/submit error:', err);
        res.status(500).json({ message: 'Erreur lors de la correction.' });
      }
    },
  );

  // Start progressive interrogation session
  router.post(
    '/learn/quiz/start',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const domainId = typeof body.domainId === 'string' ? body.domainId.trim() : '';
        const chapter =
          typeof body.chapter === 'string' && body.chapter.trim()
            ? body.chapter.trim().slice(0, 200)
            : 'all';
        const rawCount = Number(body.questionCount);
        const count =
          Number.isFinite(rawCount) && rawCount >= 1
            ? Math.min(10, Math.floor(rawCount))
            : 3;
        const rawDifficulty = typeof body.difficulty === 'string' ? body.difficulty : '';
        const difficulty = ALLOWED_DIFFICULTIES.has(rawDifficulty as LearningDifficulty)
          ? (rawDifficulty as LearningDifficulty)
          : undefined;

        if (!domainId) {
          res.status(400).json({ message: 'Sélectionne un domaine pour lancer l’interrogation.' });
          return;
        }

        const generated = await generateLearningQuestions({
          domainId,
          chapter,
          mixedQuiz: true,
          count,
          difficulty,
        });

        if (!generated.ok || generated.questions.length === 0) {
          res.status(400).json({
            code: 'INSUFFICIENT_PUBLISHED_KNOWLEDGE',
            message:
              generated.insufficientReason ||
              'Connaissances publiées insuffisantes pour lancer cette interrogation.',
          });
          return;
        }

        const domains = await knowledgeRepository.listDomains();
        const domainName = domains.find((d) => d.id === domainId)?.name ?? domainId;

        const session = teacherStore.createStudentQuizSession(req.user!, {
          domainId,
          domainName,
          chapter: chapter === 'all' ? 'Tous les chapitres publiés' : chapter,
          difficulty: generated.difficultySupported ? difficulty : undefined,
          difficultySupported: generated.difficultySupported,
          totalQuestions: generated.questions.length,
          questions: generated.questions,
        });

        res.status(201).json({
          session: sanitizeQuizSessionForStudent(session),
        });
      } catch (err) {
        console.error('[2i-learn] quiz/start error:', err);
        res.status(500).json({ message: 'Erreur lors du démarrage de l’interrogation.' });
      }
    },
  );

  // Get a student's own quiz session
  router.get(
    '/learn/quiz/:sessionId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const session = teacherStore.getStudentQuizSession(req.user!.id, req.params.sessionId);
        if (!session) {
          res.status(404).json({ message: 'Interrogation introuvable.' });
          return;
        }
        res.json({ session: sanitizeQuizSessionForStudent(session) });
      } catch (err) {
        if (err instanceof Error && err.message === 'FORBIDDEN_NOT_OWNER') {
          res.status(403).json({ message: 'Accès interdit aux données d’un autre étudiant.' });
          return;
        }
        res.status(500).json({ message: 'Erreur lors du chargement de l’interrogation.' });
      }
    },
  );

  // Answer current question in progressive quiz session and receive immediate intelligent correction
  router.post(
    '/learn/quiz/:sessionId/answer',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const session = teacherStore.getStudentQuizSession(req.user!.id, req.params.sessionId);
        if (!session) {
          res.status(404).json({ message: 'Interrogation introuvable.' });
          return;
        }
        if (session.status === 'completed' || session.currentIndex >= session.questions.length) {
          res.status(400).json({ message: 'Cette interrogation est déjà terminée.' });
          return;
        }

        const currentQ = session.questions[session.currentIndex];
        const body = (req.body ?? {}) as Record<string, unknown>;
        const studentAnswer =
          typeof body.studentAnswer === 'string' ? body.studentAnswer.trim().slice(0, 6000) : '';
        const selectedOptionIndex =
          typeof body.selectedOptionIndex === 'number' && Number.isInteger(body.selectedOptionIndex)
            ? body.selectedOptionIndex
            : undefined;

        const answerText =
          currentQ.exerciseType === 'qcm' &&
          Array.isArray(currentQ.options) &&
          typeof selectedOptionIndex === 'number' &&
          selectedOptionIndex >= 0 &&
          selectedOptionIndex < currentQ.options.length
            ? currentQ.options[selectedOptionIndex]
            : studentAnswer;

        const evaluation = await evaluateStudentAnswer({
          question: currentQ,
          studentAnswer: answerText,
          selectedOptionIndex,
        });

        const updated = teacherStore.advanceStudentQuizSession(req.user!, session.id, {
          mode: 'quiz',
          quizSessionId: session.id,
          exerciseType: currentQ.exerciseType,
          difficulty: currentQ.difficulty,
          domainId: currentQ.domainId,
          domainName: currentQ.domainName,
          chapter: currentQ.chapter,
          question: currentQ.question,
          options: currentQ.options,
          correctOptionIndex: currentQ.correctOptionIndex,
          studentAnswer: answerText,
          selectedOptionIndex,
          expectedAnswer: evaluation.expectedAnswer,
          verdict: evaluation.verdict,
          explanation: evaluation.explanation,
          notionToReview: evaluation.notionToReview,
          sourceKnowledgeIds: currentQ.sourceKnowledgeIds,
          sources: evaluation.sources,
        });

        if (!updated) {
          res.status(404).json({ message: 'Session introuvable.' });
          return;
        }

        res.json({
          attempt: updated.attempt,
          session: sanitizeQuizSessionForStudent(updated.session),
          dashboard: teacherStore.getStudentDashboardStats(req.user!.id),
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'FORBIDDEN_NOT_OWNER') {
          res.status(403).json({ message: 'Accès interdit aux données d’un autre étudiant.' });
          return;
        }
        console.error('[2i-learn] quiz/answer error:', err);
        res.status(500).json({ message: 'Erreur lors de la correction de la question.' });
      }
    },
  );

  // Private student performance dashboard
  router.get(
    '/learn/dashboard',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      res.json({
        dashboard: teacherStore.getStudentDashboardStats(req.user!.id),
      });
    },
  );

  // Private student activity history
  router.get(
    '/learn/history',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      res.json({
        history: teacherStore.getStudentHistory(req.user!.id),
      });
    },
  );

  return router;
}
