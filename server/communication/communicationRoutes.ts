import express, { type Response } from 'express';
import { teacherStore } from '../teacher/store.ts';
import { createAuthMiddleware, type AuthenticatedRequest } from '../teacher/auth.ts';
import type { MessageAttachment } from '../teacher/types.ts';

const MAX_ATTACHMENT_SIZE = 5 * 1024 * 1024; // 5MB

function sanitizeAttachments(raw: unknown): MessageAttachment[] {
  if (!Array.isArray(raw)) return [];
  const results: MessageAttachment[] = [];
  for (const item of raw.slice(0, 4)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 120) : 'piece_jointe';
    const mimeType = typeof rec.mimeType === 'string' ? rec.mimeType.trim() : 'application/octet-stream';
    const dataBase64 = typeof rec.dataBase64 === 'string' ? rec.dataBase64 : '';
    const fileType = typeof rec.fileType === 'string' ? rec.fileType : 'pdf';
    const sizeBytes = typeof rec.sizeBytes === 'number' ? rec.sizeBytes : dataBase64.length * 0.75;

    if (sizeBytes > MAX_ATTACHMENT_SIZE) {
      throw new Error('FILE_TOO_LARGE');
    }

    results.push({
      id: `att-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      name,
      fileType,
      sizeBytes,
      urlOrKey: dataBase64 ? `data:${mimeType};base64,${dataBase64}` : '',
      mimeType,
    });
  }
  return results;
}

export function createCommunicationRouter() {
  const router = express.Router();
  const { requireAuth } = createAuthMiddleware((tokenHash) =>
    teacherStore.resolveUserByTokenHash(tokenHash),
  );

  // List conversations for authenticated user
  router.get('/communication/conversations', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const convs = teacherStore.listConversationsForUser(user.id);
      res.json({ conversations: convs });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors de la récupération des conversations.' });
    }
  });

  // Get or create private conversation
  router.post('/communication/conversations/private', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const targetUserId = typeof req.body?.targetUserId === 'string' ? req.body.targetUserId.trim() : '';
      if (!targetUserId) {
        res.status(400).json({ message: 'ID du destinataire requis.' });
        return;
      }
      if (targetUserId === user.id) {
        res.status(400).json({ message: 'Impossible de démarrer une conversation avec soi-même.' });
        return;
      }

      const targetUser = teacherStore.getUserById(targetUserId);
      if (!targetUser) {
        res.status(404).json({ message: 'Utilisateur introuvable.' });
        return;
      }

      if (user.role === 'etudiant' && targetUser.role === 'enseignant') {
        const studentClasses = teacherStore.listClassMemberships({ studentId: user.id, activeOnly: true });
        const studentClassIds = new Set(studentClasses.map((m: any) => m.classId));
        const teacherAssignments = teacherStore.listTeacherAssignments({ teacherId: targetUser.id, activeOnly: true });
        const teacherClassIds = new Set(teacherAssignments.map((a: any) => a.classId));
        const hasCommonClass = [...studentClassIds].some((cId) => teacherClassIds.has(cId));
        if (!hasCommonClass && studentClassIds.size > 0) {
          res.status(403).json({ message: "Vous n'avez pas l'autorisation de contacter cet enseignant (hors de vos classes)." });
          return;
        }
      }

      const conv = teacherStore.getOrCreatePrivateConversation(user.id, targetUserId);
      res.json({ conversation: conv });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors de la création de la conversation.' });
    }
  });

  // Get or create class discussion
  router.get('/communication/class/:classId/discussion', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const classId = req.params.classId;
      const cls = teacherStore.getClassById(classId);
      if (!cls) {
        res.status(404).json({ message: 'Classe introuvable.' });
        return;
      }

      const studentMemberships = teacherStore.listClassMemberships({ studentId: user.id, activeOnly: true });
      const isMember = user.role === 'etudiant' && studentMemberships.some((m: any) => m.classId === classId);
      const isTeacherOfClass = user.role === 'enseignant' && teacherStore.listTeacherAssignments({ teacherId: user.id, classId, activeOnly: true }).length > 0;
      const isAdmin = user.role === 'admin_principal';

      if (!isMember && !isTeacherOfClass && !isAdmin) {
        res.status(403).json({ message: "Accès refusé à cette discussion de classe." });
        return;
      }

      const members = teacherStore.listClassMemberships({ classId, activeOnly: true });
      const memberIds = members.map((m: any) => m.studentId);
      const assignments = teacherStore.listTeacherAssignments({ classId, activeOnly: true });
      for (const a of assignments) {
        memberIds.push(a.teacherId);
      }

      const conv = teacherStore.getOrCreateClassConversation(classId, memberIds);
      const messages = teacherStore.listMessages(conv.id);
      teacherStore.markMessagesRead(conv.id, user.id);

      res.json({ conversation: conv, messages });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors du chargement de la discussion de classe.' });
    }
  });

  // Get or create group discussion
  router.get('/communication/group/:groupId/discussion', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const groupId = req.params.groupId;
      const grp = teacherStore.getClassGroupById(groupId);
      if (!grp) {
        res.status(404).json({ message: 'Groupe introuvable.' });
        return;
      }

      const groupMembers = teacherStore.listGroupMemberships({ groupId, activeOnly: true });
      const isMember = user.role === 'etudiant' && groupMembers.some((m: any) => m.studentId === user.id);
      const isTeacherOrAdmin = user.role === 'enseignant' || user.role === 'admin_principal';

      if (!isMember && !isTeacherOrAdmin) {
        res.status(403).json({ message: "Accès refusé à ce groupe de travail." });
        return;
      }

      const memberIds = groupMembers.map((m: any) => m.studentId);
      const conv = teacherStore.getOrCreateGroupConversation(groupId, memberIds);
      const messages = teacherStore.listMessages(conv.id);
      teacherStore.markMessagesRead(conv.id, user.id);

      res.json({ conversation: conv, messages });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors du chargement du groupe.' });
    }
  });

  // List messages in a conversation
  router.get('/communication/conversations/:id/messages', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const convId = req.params.id;
      const conv = teacherStore.getConversationById(convId);
      if (!conv || !conv.participantIds.includes(user.id)) {
        res.status(403).json({ message: "Accès refusé à cette conversation." });
        return;
      }

      const messages = teacherStore.listMessages(convId);
      teacherStore.markMessagesRead(convId, user.id);
      res.json({ conversation: conv, messages });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors du chargement des messages.' });
    }
  });

  // Send message
  router.post('/communication/conversations/:id/messages', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const convId = req.params.id;
      const conv = teacherStore.getConversationById(convId);
      if (!conv || !conv.participantIds.includes(user.id)) {
        res.status(403).json({ message: "Accès refusé à cette conversation." });
        return;
      }

      const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
      let attachments: MessageAttachment[] = [];
      try {
        attachments = sanitizeAttachments(req.body?.attachments);
      } catch {
        res.status(400).json({ message: 'Pièce jointe trop volumineuse (max 5 Mo).' });
        return;
      }

      if (!content && attachments.length === 0) {
        res.status(400).json({ message: 'Le message est vide.' });
        return;
      }

      const msg = teacherStore.sendMessage(convId, user.id, user.fullName, user.role, content, attachments);
      res.json({ message: msg });
    } catch (err) {
      res.status(500).json({ message: "Erreur lors de l'envoi du message." });
    }
  });

  // Archive conversation
  router.post('/communication/conversations/:id/archive', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const convId = req.params.id;
      const success = teacherStore.archiveConversation(convId, user.id);
      if (!success) {
        res.status(404).json({ message: 'Conversation introuvable.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ message: "Erreur lors de l'archivage." });
    }
  });

  // Report message
  router.post('/communication/messages/:id/report', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const msgId = req.params.id;
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : 'Contenu inapproprié';
      const report = teacherStore.reportMessage(msgId, user.id, user.fullName, reason);
      res.json({ report });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors du signalement.' });
    }
  });

  // Pedagogical Questions endpoints
  router.get('/communication/questions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const questions = teacherStore.listPedagogicalQuestions(user.id, user.role);
      res.json({ questions });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors du chargement des questions pédagogiques.' });
    }
  });

  router.post('/communication/questions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      if (user.role !== 'etudiant') {
        res.status(403).json({ message: 'Seuls les étudiants peuvent poser des questions pédagogiques.' });
        return;
      }

      const domainId = typeof req.body?.domainId === 'string' ? req.body.domainId.trim() : '';
      const domainName = typeof req.body?.domainName === 'string' ? req.body.domainName.trim() : 'Domaine';
      const chapter = typeof req.body?.chapter === 'string' ? req.body.chapter.trim() : 'Chapitre';
      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      const teacherId = typeof req.body?.teacherId === 'string' && req.body.teacherId.trim() ? req.body.teacherId.trim() : undefined;

      if (!domainId || !question) {
        res.status(400).json({ message: 'Domaine et question requis.' });
        return;
      }

      let attachments: MessageAttachment[] = [];
      try {
        attachments = sanitizeAttachments(req.body?.attachments);
      } catch {
        res.status(400).json({ message: 'Pièce jointe trop volumineuse.' });
        return;
      }

      const q = teacherStore.createPedagogicalQuestion(user.id, user.fullName, domainId, domainName, chapter, question, teacherId, attachments);
      res.json({ question: q });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors de la création de la question.' });
    }
  });

  router.post('/communication/questions/:id/reply', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const qId = req.params.id;
      const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
      const setResolved = Boolean(req.body?.setResolved);

      let attachments: MessageAttachment[] = [];
      try {
        attachments = sanitizeAttachments(req.body?.attachments);
      } catch {
        res.status(400).json({ message: 'Pièce jointe trop volumineuse.' });
        return;
      }

      if (!content && attachments.length === 0) {
        res.status(400).json({ message: 'Réponse vide.' });
        return;
      }

      const updated = teacherStore.replyPedagogicalQuestion(qId, user.id, user.fullName, user.role, content, attachments, setResolved);
      if (!updated) {
        res.status(404).json({ message: 'Question introuvable.' });
        return;
      }

      res.json({ question: updated });
    } catch (err) {
      res.status(500).json({ message: "Erreur lors de l'envoi de la réponse." });
    }
  });

  router.post('/communication/questions/:id/close', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const qId = req.params.id;
      const closed = teacherStore.closePedagogicalQuestion(qId);
      if (!closed) {
        res.status(404).json({ message: 'Question introuvable.' });
        return;
      }
      res.json({ question: closed });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors de la clôture.' });
    }
  });

  // Notifications endpoints
  router.get('/communication/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const notifications = teacherStore.listNotifications(user.id);
      res.json({ notifications });
    } catch (err) {
      res.status(500).json({ message: 'Erreur lors de la récupération des notifications.' });
    }
  });

  router.post('/communication/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const notifId = req.params.id;
      teacherStore.markNotificationRead(notifId, user.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ message: 'Erreur.' });
    }
  });

  router.post('/communication/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      teacherStore.markAllNotificationsRead(user.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ message: 'Erreur.' });
    }
  });

  // Moderation endpoints (Admin / Teacher)
  router.get('/admin/communication/reports', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      if (user.role !== 'admin_principal' && user.role !== 'enseignant') {
        res.status(403).json({ message: 'Accès réservé aux administrateurs et enseignants.' });
        return;
      }
      const reports = teacherStore.listMessageReports();
      const actions = teacherStore.listModerationActions();
      res.json({ reports, actions });
    } catch (err) {
      res.status(500).json({ message: 'Erreur.' });
    }
  });

  router.post('/admin/communication/reports/:id/resolve', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      if (user.role !== 'admin_principal' && user.role !== 'enseignant') {
        res.status(403).json({ message: 'Accès refusé.' });
        return;
      }
      const reportId = req.params.id;
      const action = typeof req.body?.action === 'string' ? req.body.action : 'resolve';
      const success = teacherStore.resolveReport(reportId, action as any, user.id, user.fullName);
      if (!success) {
        res.status(404).json({ message: 'Signalement introuvable.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ message: 'Erreur.' });
    }
  });

  return router;
}
