import crypto from 'node:crypto';
import express, { type Response } from 'express';
import { teacherStore } from '../teacher/store.ts';
import { createAuthMiddleware, type AuthenticatedRequest } from '../teacher/auth.ts';
import type {
  StudentNoteRecord,
  StudentSheetRecord,
  StudentPersonalDocumentRecord,
  StudentFolderRecord,
  StudentFavoriteRecord,
  StudentCalendarEventRecord,
  StudentTaskRecord,
} from '../teacher/types.ts';

function genId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

export function createPersonalRouter() {
  const router = express.Router();
  const { requireAuth } = createAuthMiddleware((tokenHash) =>
    teacherStore.resolveUserByTokenHash(tokenHash),
  );

  // Get full personal workspace data
  router.get('/student/workspace', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const student = req.user!;
      if (student.role !== 'etudiant') {
        res.status(403).json({ message: 'Espace réservé aux étudiants.' });
        return;
      }

      const notes = teacherStore.listStudentNotes(student.id);
      const sheets = teacherStore.listStudentSheets(student.id);
      const docs = teacherStore.listStudentPersonalDocs(student.id);
      const folders = teacherStore.listStudentFolders(student.id);
      const favorites = teacherStore.listStudentFavorites(student.id);
      const calendarEvents = teacherStore.listStudentCalendarEvents(student.id);
      const tasks = teacherStore.listStudentTasks(student.id);

      // Also pull official scheduled exams to appear in calendar automatically
      const allExams = teacherStore.listExams().filter((e) => e.mode === 'official');
      const studentMemberships = teacherStore.listClassMemberships({ studentId: student.id, activeOnly: true });
      const studentClassIds = new Set(studentMemberships.map((m: any) => m.classId));

      const visibleExams = allExams.filter((ex) => {
        if (ex.status !== 'published' && ex.status !== 'scheduled') return false;
        if (!ex.visibilityScope || ex.visibilityScope === 'public') return true;
        if (ex.classId && studentClassIds.has(ex.classId)) return true;
        if (ex.allowedStudentIds && ex.allowedStudentIds.includes(student.id)) return true;
        return false;
      });

      res.json({
        notes,
        sheets,
        docs,
        folders,
        favorites,
        calendarEvents,
        tasks,
        officialExams: visibleExams.map((ex) => ({
          id: `exam-cal-${ex.id}`,
          studentId: student.id,
          title: `Examen officiel : ${ex.title}`,
          description: ex.description,
          eventType: 'exam' as const,
          startAt: ex.startAt || new Date().toISOString(),
          reminder: true,
          sourceExamId: ex.id,
          createdAt: ex.createdAt,
        })),
      });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors du chargement de l’espace personnel.' });
    }
  });

  // Notes Endpoints
  router.post('/student/notes', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const student = req.user!;
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : 'Nouvelle note';
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      const domainId = typeof req.body?.domainId === 'string' ? req.body.domainId : '';
      const domainName = typeof req.body?.domainName === 'string' ? req.body.domainName : 'Général';
      const chapter = typeof req.body?.chapter === 'string' ? req.body.chapter : 'Général';
      const noteId = typeof req.body?.id === 'string' && req.body.id ? req.body.id : genId('note');

      const now = new Date().toISOString();
      const note: StudentNoteRecord = {
        id: noteId,
        studentId: student.id,
        title,
        content,
        domainId,
        domainName,
        chapter,
        createdAt: now,
        updatedAt: now,
      };

      const saved = teacherStore.saveStudentNote(note);
      res.json({ note: saved });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors de l’enregistrement de la note.' });
    }
  });

  router.delete('/student/notes/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const student = req.user!;
      const success = teacherStore.deleteStudentNote(req.params.id, student.id);
      if (!success) {
        res.status(404).json({ message: 'Note introuvable.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors de la suppression.' });
    }
  });

  // Revision Sheets Endpoints
  router.post('/student/sheets', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const student = req.user!;
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : 'Fiche de révision';
      const definition = typeof req.body?.definition === 'string' ? req.body.definition : '';
      const explanations = typeof req.body?.explanations === 'string' ? req.body.explanations : '';
      const formulas = typeof req.body?.formulas === 'string' ? req.body.formulas : '';
      const examples = typeof req.body?.examples === 'string' ? req.body.examples : '';
      const domainId = typeof req.body?.domainId === 'string' ? req.body.domainId : '';
      const domainName = typeof req.body?.domainName === 'string' ? req.body.domainName : 'Général';
      const chapter = typeof req.body?.chapter === 'string' ? req.body.chapter : 'Général';
      const sourceKnowledgeId = typeof req.body?.sourceKnowledgeId === 'string' ? req.body.sourceKnowledgeId : undefined;
      const sourceReference = typeof req.body?.sourceReference === 'string' ? req.body.sourceReference : undefined;
      const sheetId = typeof req.body?.id === 'string' && req.body.id ? req.body.id : genId('sheet');

      const now = new Date().toISOString();
      const sheet: StudentSheetRecord = {
        id: sheetId,
        studentId: student.id,
        title,
        definition,
        explanations,
        formulas,
        examples,
        domainId,
        domainName,
        chapter,
        sourceKnowledgeId,
        sourceReference,
        createdAt: now,
        updatedAt: now,
      };

      const saved = teacherStore.saveStudentSheet(sheet);
      res.json({ sheet: saved });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors de l’enregistrement de la fiche.' });
    }
  });

  router.delete('/student/sheets/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const student = req.user!;
      const success = teacherStore.deleteStudentSheet(req.params.id, student.id);
      if (!success) {
        res.status(404).json({ message: 'Fiche introuvable.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors de la suppression.' });
    }
  });

  // Personal Documents Endpoints
  router.post('/student/docs', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const student = req.user!;
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : 'Document';
      const fileType = typeof req.body?.fileType === 'string' ? req.body.fileType : 'pdf';
      const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'application/octet-stream';
      const folderId = typeof req.body?.folderId === 'string' && req.body.folderId ? req.body.folderId : undefined;
      const sizeBytes = typeof req.body?.sizeBytes === 'number' ? req.body.sizeBytes : dataBase64.length * 0.75;

      const doc: StudentPersonalDocumentRecord = {
        id: genId('pdoc'),
        studentId: student.id,
        name,
        fileType,
        sizeBytes,
        folderId,
        urlOrKey: dataBase64 ? `data:${mimeType};base64,${dataBase64}` : '',
        mimeType,
        createdAt: new Date().toISOString(),
      };

      const saved = teacherStore.saveStudentPersonalDoc(doc);
      res.json({ doc: saved });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors de l’importation du document.' });
    }
  });

  router.delete('/student/docs/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const student = req.user!;
      const success = teacherStore.deleteStudentPersonalDoc(req.params.id, student.id);
      if (!success) {
        res.status(404).json({ message: 'Document introuvable.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors de la suppression.' });
    }
  });

  // Folders Endpoints
  router.post('/student/folders', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const student = req.user!;
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : 'Dossier';
      const type = (typeof req.body?.type === 'string' ? req.body.type : 'document') as any;

      const folder: StudentFolderRecord = {
        id: genId('folder'),
        studentId: student.id,
        name,
        type,
        createdAt: new Date().toISOString(),
      };

      const saved = teacherStore.saveStudentFolder(folder);
      res.json({ folder: saved });
    } catch (err) {
      res.status(500).json({ message: 'Erreur.' });
    }
  });

  router.delete('/student/folders/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const student = req.user!;
      const success = teacherStore.deleteStudentFolder(req.params.id, student.id);
      if (!success) {
        res.status(404).json({ message: 'Dossier introuvable.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ message: 'Erreur.' });
    }
  });

  // Favorites Endpoints
  router.post('/student/favorites', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const student = req.user!;
      const targetType = (typeof req.body?.targetType === 'string' ? req.body.targetType : 'course') as any;
      const targetId = typeof req.body?.targetId === 'string' ? req.body.targetId : '';
      const title = typeof req.body?.title === 'string' ? req.body.title : 'Favori';
      const domainId = typeof req.body?.domainId === 'string' ? req.body.domainId : '';
      const domainName = typeof req.body?.domainName === 'string' ? req.body.domainName : 'Général';

      const fav: StudentFavoriteRecord = {
        id: genId('fav'),
        studentId: student.id,
        targetType,
        targetId,
        title,
        domainId,
        domainName,
        createdAt: new Date().toISOString(),
      };

      const saved = teacherStore.saveStudentFavorite(fav);
      res.json({ favorite: saved });
    } catch (err) {
      res.status(500).json({ message: 'Erreur.' });
    }
  });

  router.delete('/student/favorites/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const student = req.user!;
      const success = teacherStore.deleteStudentFavorite(req.params.id, student.id);
      if (!success) {
        res.status(404).json({ message: 'Favori introuvable.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ message: 'Erreur.' });
    }
  });

  // Calendar Events Endpoints
  router.post('/student/calendar', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const student = req.user!;
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : 'Événement';
      const description = typeof req.body?.description === 'string' ? req.body.description : '';
      const eventType = (typeof req.body?.eventType === 'string' ? req.body.eventType : 'study') as any;
      const startAt = typeof req.body?.startAt === 'string' ? req.body.startAt : new Date().toISOString();
      const reminder = Boolean(req.body?.reminder);

      const ev: StudentCalendarEventRecord = {
        id: genId('ev'),
        studentId: student.id,
        title,
        description,
        eventType,
        startAt,
        reminder,
        createdAt: new Date().toISOString(),
      };

      const saved = teacherStore.saveStudentCalendarEvent(ev);
      res.json({ event: saved });
    } catch (err) {
      res.status(500).json({ message: 'Erreur.' });
    }
  });

  router.delete('/student/calendar/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const student = req.user!;
      const success = teacherStore.deleteStudentCalendarEvent(req.params.id, student.id);
      if (!success) {
        res.status(404).json({ message: 'Événement introuvable.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ message: 'Erreur.' });
    }
  });

  // Tasks Endpoints
  router.post('/student/tasks', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const student = req.user!;
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : 'Tâche';
      const dueDate = typeof req.body?.dueDate === 'string' ? req.body.dueDate : undefined;
      const priority = (typeof req.body?.priority === 'string' ? req.body.priority : 'moyenne') as any;
      const domainId = typeof req.body?.domainId === 'string' ? req.body.domainId : undefined;
      const domainName = typeof req.body?.domainName === 'string' ? req.body.domainName : undefined;
      const completed = Boolean(req.body?.completed);
      const taskId = typeof req.body?.id === 'string' && req.body.id ? req.body.id : genId('task');

      const now = new Date().toISOString();
      const task: StudentTaskRecord = {
        id: taskId,
        studentId: student.id,
        title,
        dueDate,
        priority,
        domainId,
        domainName,
        completed,
        createdAt: now,
        updatedAt: now,
      };

      const saved = teacherStore.saveStudentTask(task);
      res.json({ task: saved });
    } catch (err) {
      res.status(500).json({ message: 'Erreur.' });
    }
  });

  router.delete('/student/tasks/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const student = req.user!;
      const success = teacherStore.deleteStudentTask(req.params.id, student.id);
      if (!success) {
        res.status(404).json({ message: 'Tâche introuvable.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ message: 'Erreur.' });
    }
  });

  return router;
}
