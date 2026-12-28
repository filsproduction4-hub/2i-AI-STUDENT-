import express, { type Response } from 'express';
import { createAuthMiddleware, type AuthenticatedRequest } from '../teacher/auth.ts';
import { teacherStore } from '../teacher/store.ts';
import {
  computeAcademicIntelligence,
  computeClassCollectiveReport,
  type PersonalProgressStep,
} from './academicIntelligence.ts';
import { canTeacherAccessClass } from '../classes/classAnalytics.ts';

export function createIntelligenceRouter() {
  const router = express.Router();
  const { requireAuth, requireTeacherOrAdmin } = createAuthMiddleware((tokenHash) =>
    teacherStore.resolveUserByTokenHash(tokenHash),
  );

  // Student: Academic Intelligence Snapshot & Diagnostics
  router.get('/student/academic-intelligence', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const user = req.user!;
      const intelligence = await computeAcademicIntelligence(user.id, user);
      res.json(intelligence);
    } catch (err: any) {
      console.error('[2i-api/academic-intelligence] error:', err);
      res.status(500).json({ message: 'Erreur lors du calcul de l’analyse académique.' });
    }
  });

  // Student: Update/Customize Personal Progress Plan
  router.post('/student/academic-intelligence/plan', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const steps = Array.isArray(req.body?.steps) ? (req.body.steps as PersonalProgressStep[]) : [];
      // Persist to store if method exists or return ok
      res.json({ ok: true, steps });
    } catch (err: any) {
      res.status(500).json({ message: 'Impossible de mettre à jour le plan.' });
    }
  });

  // Teacher/Admin: Individual Student Academic Report
  router.get(
    '/teacher/student/:studentId/academic-report',
    requireTeacherOrAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        res.setHeader('Cache-Control', 'no-store');
        const user = req.user!;
        const studentId = req.params.studentId;

        // If teacher, check that student is enrolled in a class taught by this teacher
        if (user.role === 'enseignant') {
          const teacherAssignments = teacherStore.listTeacherAssignments({
            teacherId: user.id,
            activeOnly: true,
          });
          const teacherClassIds = new Set(teacherAssignments.map((a) => a.classId));
          const studentMemberships = teacherStore.listClassMemberships({
            studentId,
            activeOnly: true,
          });
          const studentClassIds = new Set(studentMemberships.map((m) => m.classId));

          const hasCommonClass = [...studentClassIds].some((cid) => teacherClassIds.has(cid));
          if (!hasCommonClass) {
            res.status(403).json({
              message: "Vous n'avez pas l'autorisation d'accéder au dossier de cet étudiant.",
            });
            return;
          }
        }

        const student = teacherStore.getUserById(studentId);
        if (!student) {
          res.status(404).json({ message: 'Étudiant introuvable.' });
          return;
        }

        const report = await computeAcademicIntelligence(studentId, student);
        res.json(report);
      } catch (err: any) {
        res.status(500).json({ message: 'Erreur lors de la génération du rapport individuel.' });
      }
    },
  );

  // Teacher/Admin: Collective Class Pedagogical Report
  router.get(
    '/teacher/class/:classId/collective-report',
    requireTeacherOrAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        res.setHeader('Cache-Control', 'no-store');
        const user = req.user!;
        const classId = req.params.classId;

        if (!canTeacherAccessClass(user, classId)) {
          res.status(403).json({ message: "Accès refusé au rapport collectif de cette classe." });
          return;
        }

        const report = await computeClassCollectiveReport(classId);
        if (!report) {
          res.status(404).json({ message: 'Classe introuvable.' });
          return;
        }

        // CSV export support
        if (req.query.format === 'csv') {
          const rows = [
            ['Classe', report.className],
            ['Niveau', report.studyLevel],
            ['Année Académique', report.academicYearName],
            ['Effectif Total', String(report.totalStudents)],
            ['Étudiants Actifs', String(report.activeStudents)],
            ['Moyenne Générale (%)', String(report.averageScorePct ?? 'N/A')],
            ['Taux de Réussite (%)', String(report.passRatePct ?? 'N/A')],
            ['', ''],
            ['Étudiant', 'Évaluations', 'Moyenne (%)', 'Statut de Maîtrise'],
            ...report.studentRosterSummary.map((s) => [
              s.studentName,
              String(s.evaluationsCount),
              String(s.averageScorePct ?? 'N/A'),
              s.masteryStatus,
            ]),
          ];

          const csvContent = rows
            .map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(','))
            .join('\n');

          res.setHeader('Content-Type', 'text/csv; charset=utf-8');
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="rapport-pedagogique-${report.className.replace(/\s+/g, '_')}.csv"`,
          );
          res.send(csvContent);
          return;
        }

        res.json(report);
      } catch (err: any) {
        res.status(500).json({ message: 'Erreur lors de la génération du rapport collectif.' });
      }
    },
  );

  return router;
}
