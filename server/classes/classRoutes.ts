import crypto from 'node:crypto';
import express, { type Response } from 'express';
import { getEffectiveExamStatus } from '../exams/examEngine.ts';
import { isItemPublished } from '../knowledge/searchIndex.ts';
import { knowledgeRepository } from '../knowledge/storageAdapters.ts';
import { createAuthMiddleware, type AuthenticatedRequest } from '../teacher/auth.ts';
import { teacherStore } from '../teacher/store.ts';
import type {
  AcademicYearRecord,
  AnnouncementCategory,
  ClassAnnouncementRecord,
  ClassGroupRecord,
  ClassJoinRequestRecord,
  ClassMembershipRecord,
  ClassroomRecord,
  EnrollmentMethod,
  GroupMembershipRecord,
  InviteCodeRecord,
  TeacherClassAssignmentRecord,
} from '../teacher/types.ts';
import {
  canStudentAccessExamByClassScope,
  canTeacherAccessClass,
  canTeacherAccessGroup,
  computeCollectiveAnalytics,
  computeStudentProgressSnapshot,
  getStudentVisibleAnnouncements,
  getTeacherActiveAssignmentForClass,
  isStudentEnrolledInClass,
  type StudentInClassSummary,
} from './classAnalytics.ts';

function genId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

function generateJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (len: number) => {
    let out = '';
    const bytes = crypto.randomBytes(len);
    for (let i = 0; i < len; i++) {
      out += chars[bytes[i] % chars.length];
    }
    return out;
  };
  return `2I-${pick(4)}-${pick(4)}`;
}

const ALLOWED_ANN_CATEGORIES = new Set<AnnouncementCategory>([
  'cours',
  'evaluation',
  'programme',
  'consigne',
  'rappel',
]);

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function createClassRouter() {
  const router = express.Router();
  const { requireAuth, requireAdmin, requireTeacherOrAdmin } = createAuthMiddleware((tokenHash) =>
    teacherStore.resolveUserByTokenHash(tokenHash),
  );

  // =========================================================================
  // STUDENT: « MA CLASSE » DASHBOARD, DISCOVERY, JOIN BY CODE & PROGRESSION
  // =========================================================================

  router.get('/student/my-class', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const student = req.user!;
      const [domains, allItems] = await Promise.all([
        knowledgeRepository.listDomains(),
        teacherStore.listItems(),
      ]);
      const domainMap = new Map(domains.map((d) => [d.id, d]));
      const publishedByDomain = new Map<string, number>();
      const publishedItemsList = allItems.filter((i) => isItemPublished(i));
      for (const item of publishedItemsList) {
        publishedByDomain.set(item.domainId, (publishedByDomain.get(item.domainId) ?? 0) + 1);
      }

      const memberships = teacherStore.listClassMemberships({
        studentId: student.id,
        activeOnly: true,
      });
      const allGroupMemberships = teacherStore.listGroupMemberships({
        studentId: student.id,
        activeOnly: true,
      });
      const allYears = new Map(teacherStore.listAcademicYears().map((y) => [y.id, y]));
      const allUsers = new Map(teacherStore.listUsers().map((u) => [u.id, u]));
      const nowMs = Date.now();

      const enrolledClasses = memberships
        .map((m) => {
          const cls = teacherStore.getClassById(m.classId);
          if (!cls) return null;
          const year = allYears.get(cls.academicYearId) ?? null;
          const myGroupIds = allGroupMemberships
            .filter((gm) => gm.classId === cls.id)
            .map((gm) => gm.groupId);
          const myGroups = teacherStore
            .listClassGroups(cls.id)
            .filter((g) => myGroupIds.includes(g.id));

          // Active teachers assigned to this class (and overlapping with student's groups if scoped)
          const teachers = teacherStore
            .listTeacherAssignments({ classId: cls.id, activeOnly: true })
            .filter((a) => a.allGroups || a.groupIds.some((gid) => myGroupIds.includes(gid)))
            .map((a) => {
              const tUser = allUsers.get(a.teacherId);
              if (!tUser || !tUser.active) return null;
              return {
                teacherId: tUser.id,
                fullName: tUser.fullName,
                bio: tUser.bio,
                domainNames: (a.domainIds.length > 0 ? a.domainIds : cls.domainIds).map(
                  (id) => domainMap.get(id)?.name ?? id,
                ),
                groupNames: a.allGroups
                  ? ['Toute la classe']
                  : myGroups.filter((g) => a.groupIds.includes(g.id)).map((g) => g.name),
              };
            })
            .filter((x): x is NonNullable<typeof x> => Boolean(x));

          const classDomains = cls.domainIds
            .map((id) => domainMap.get(id))
            .filter((d): d is NonNullable<typeof d> => Boolean(d))
            .map((d) => ({ id: d.id, code: d.code, name: d.name, description: d.description }));

          const progress = computeStudentProgressSnapshot(
            student.id,
            cls.domainIds,
            publishedByDomain,
          );

          return {
            membershipId: m.id,
            enrollmentMethod: m.enrollmentMethod,
            joinedAt: m.joinedAt,
            id: cls.id,
            name: cls.name,
            description: cls.description,
            studyLevel: cls.studyLevel,
            status: cls.status,
            academicYear: year
              ? { id: year.id, name: year.name, status: year.status, startDate: year.startDate, endDate: year.endDate }
              : null,
            domains: classDomains,
            groups: myGroups.map((g) => ({
              id: g.id,
              name: g.name,
              description: g.description,
              status: g.status,
            })),
            teachers,
            progress,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const enrolledClassIds = new Set(enrolledClasses.map((c) => c.id));
      const enrolledDomainIds = new Set(
        enrolledClasses.flatMap((c) => c.domains.map((d) => d.id)),
      );

      // Scheduled/published official exams accessible to this student (class/group/student or class domains)
      const scheduledExams = teacherStore
        .listExams()
        .filter((exam) => {
          if (exam.status === 'draft' || exam.mode !== 'official') return false;
          if (!canStudentAccessExamByClassScope(exam, student)) return false;
          if (exam.classId) return enrolledClassIds.has(exam.classId);
          return enrolledDomainIds.has(exam.domainId);
        })
        .map((exam) => ({
          id: exam.id,
          title: exam.title,
          domainName: exam.domainName,
          className: exam.className,
          groupName: exam.groupName,
          visibilityScope: exam.visibilityScope ?? 'public',
          effectiveStatus: getEffectiveExamStatus(exam, nowMs),
          startAt: exam.startAt,
          endAt: exam.endAt,
          durationMinutes: exam.durationMinutes,
          questionCount: exam.questions.length,
          totalPoints: exam.totalPoints,
        }));

      // Recommended exercises from class domains (published knowledge items with exercises)
      const suggestedExercises = publishedItemsList
        .filter((it) => enrolledDomainIds.has(it.domainId) && it.exercises.length > 0)
        .slice(0, 8)
        .map((it) => ({
          knowledgeId: it.id,
          code: it.code,
          title: it.title,
          domainId: it.domainId,
          domainName: domainMap.get(it.domainId)?.name ?? it.domainId,
          chapter: it.chapter,
          exercisesCount: it.exercises.length,
        }));

      const announcements = getStudentVisibleAnnouncements(student.id, nowMs).map((ann) => ({
        ...ann,
        className: teacherStore.getClassById(ann.classId)?.name ?? 'Classe',
      }));

      // Individual exam & learning results (strictly the authenticated student's own records)
      const myExamAttempts = teacherStore
        .listExamAttempts({ studentId: student.id })
        .filter((a) => a.status !== 'in_progress')
        .slice(0, 20)
        .map((a) => ({
          attemptId: a.id,
          examId: a.examId,
          examTitle: a.examTitle,
          mode: a.mode,
          domainName: a.domainName,
          scoreEarned: a.scoreEarned,
          scoreMax: a.scoreMax,
          percentage: a.percentage,
          status: a.status,
          submittedAt: a.submittedAt ?? a.updatedAt,
        }));

      const myLearningStats = teacherStore.getStudentDashboardStats(student.id);
      const myJoinRequests = teacherStore
        .listClassJoinRequests({ studentId: student.id })
        .map((r) => ({
          ...r,
          className: teacherStore.getClassById(r.classId)?.name ?? 'Classe',
        }));

      res.json({
        classes: enrolledClasses,
        announcements,
        scheduledExams,
        suggestedExercises,
        recentExamResults: myExamAttempts,
        learningStats: myLearningStats,
        joinRequests: myJoinRequests,
      });
    } catch (err) {
      console.error('[2i-classes] student/my-class error:', err);
      res.status(500).json({ message: 'Impossible de charger ton espace Ma Classe.' });
    }
  });

  // Discover open classes (NO private rosters, NO invite codes, NO private announcements)
  router.get('/student/classes/discover', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const student = req.user!;
    const domains = await knowledgeRepository.listDomains();
    const domainNameMap = new Map(domains.map((d) => [d.id, d.name]));
    const years = new Map(teacherStore.listAcademicYears().map((y) => [y.id, y]));
    const myMemberships = new Set(
      teacherStore.listClassMemberships({ studentId: student.id, activeOnly: true }).map((m) => m.classId),
    );
    const myRequests = new Map(
      teacherStore
        .listClassJoinRequests({ studentId: student.id })
        .filter((r) => r.status === 'pending')
        .map((r) => [r.classId, r]),
    );

    const openClasses = teacherStore
      .listClasses()
      .filter((cls) => {
        if (cls.status !== 'active') return false;
        const yr = years.get(cls.academicYearId);
        if (yr && yr.status === 'closed') return false;
        return cls.allowJoinRequests !== false;
      })
      .map((cls) => ({
        id: cls.id,
        name: cls.name,
        description: cls.description,
        studyLevel: cls.studyLevel,
        academicYearName: years.get(cls.academicYearId)?.name ?? '',
        domainNames: cls.domainIds.map((id) => domainNameMap.get(id) ?? id),
        alreadyEnrolled: myMemberships.has(cls.id),
        pendingRequest: myRequests.has(cls.id),
      }));

    res.json({ classes: openClasses });
  });

  // Strictly protected single class view for student (403 if not enrolled!)
  router.get('/student/classes/:classId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const cls = teacherStore.getClassById(req.params.classId);
    if (!cls) {
      res.status(404).json({ message: 'Classe introuvable.' });
      return;
    }
    const isAllowed =
      user.role === 'admin_principal' ||
      (user.role === 'enseignant' && canTeacherAccessClass(user, cls.id)) ||
      isStudentEnrolledInClass(user.id, cls.id);

    if (!isAllowed) {
      res.status(403).json({
        code: 'FORBIDDEN_CLASS_ACCESS',
        message: 'Tu n’es pas autorisé à consulter les données de cette classe.',
      });
      return;
    }

    const domains = await knowledgeRepository.listDomains();
    const domainMap = new Map(domains.map((d) => [d.id, d]));
    const year = teacherStore.getAcademicYearById(cls.academicYearId);
    const myGroupIds = new Set(
      teacherStore
        .listGroupMemberships({ classId: cls.id, studentId: user.id, activeOnly: true })
        .map((g) => g.groupId),
    );
    const myGroups = teacherStore.listClassGroups(cls.id).filter((g) => myGroupIds.has(g.id));

    res.json({
      classroom: {
        id: cls.id,
        name: cls.name,
        description: cls.description,
        studyLevel: cls.studyLevel,
        status: cls.status,
        academicYearName: year?.name ?? '',
        domains: cls.domainIds.map((id) => ({
          id,
          name: domainMap.get(id)?.name ?? id,
        })),
        myGroups: myGroups.map((g) => ({ id: g.id, name: g.name, description: g.description })),
      },
    });
  });

  // Join a class or group using an invitation code
  router.post('/student/join-by-code', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const student = req.user!;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawCode = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    const expectedClassId =
      typeof body.classId === 'string' && body.classId.trim() ? body.classId.trim() : undefined;

    if (!rawCode) {
      res.status(400).json({ message: 'Saisis un code d’invitation.' });
      return;
    }

    const invite = teacherStore.getInviteCodeByCode(rawCode);
    if (!invite) {
      res.status(404).json({ code: 'INVALID_INVITE_CODE', message: 'Code d’invitation invalide.' });
      return;
    }
    if (expectedClassId && invite.classId !== expectedClassId) {
      res.status(403).json({
        code: 'INVITE_CLASS_MISMATCH',
        message: 'Ce code d’invitation ne correspond pas à la classe demandée.',
      });
      return;
    }
    if (!invite.active) {
      res.status(403).json({
        code: 'INVITE_CODE_DISABLED',
        message: 'Ce code d’invitation a été désactivé.',
      });
      return;
    }
    if (invite.expiresAt && new Date(invite.expiresAt).getTime() <= Date.now()) {
      res.status(403).json({
        code: 'INVITE_CODE_EXPIRED',
        message: 'Ce code d’invitation a expiré.',
      });
      return;
    }
    if (typeof invite.maxUses === 'number' && invite.maxUses > 0 && invite.usesCount >= invite.maxUses) {
      res.status(403).json({
        code: 'INVITE_CODE_LIMIT_REACHED',
        message: 'Ce code d’invitation a atteint son nombre maximal d’utilisations.',
      });
      return;
    }

    const cls = teacherStore.getClassById(invite.classId);
    if (!cls || cls.status !== 'active') {
      res.status(403).json({
        code: 'CLASS_UNAVAILABLE',
        message: 'Cette classe n’est pas active ou a été archivée.',
      });
      return;
    }
    const year = teacherStore.getAcademicYearById(cls.academicYearId);
    if (year && year.status === 'closed') {
      res.status(403).json({
        code: 'ACADEMIC_YEAR_CLOSED',
        message: 'L’année académique de cette classe est clôturée.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    // Prevent duplicate active class membership
    const existingClassMember = teacherStore
      .listClassMemberships({ classId: cls.id, studentId: student.id })
      .find((m) => m.status === 'active');

    let addedNewMembership = false;
    if (!existingClassMember) {
      const membership: ClassMembershipRecord = {
        id: genId('clm'),
        classId: cls.id,
        studentId: student.id,
        enrollmentMethod: 'invite_code',
        inviteCodeId: invite.id,
        status: 'active',
        joinedAt: nowIso,
        updatedAt: nowIso,
      };
      teacherStore.saveClassMembership(membership);
      addedNewMembership = true;
    }

    // Associate group if invite targets a group
    let joinedGroupName: string | undefined;
    if (invite.groupId) {
      const grp = teacherStore.getClassGroupById(invite.groupId);
      if (grp && grp.status === 'active') {
        joinedGroupName = grp.name;
        const existingGrpMember = teacherStore
          .listGroupMemberships({ groupId: grp.id, studentId: student.id })
          .find((gm) => gm.status === 'active');
        if (!existingGrpMember) {
          const gm: GroupMembershipRecord = {
            id: genId('grm'),
            classId: cls.id,
            groupId: grp.id,
            studentId: student.id,
            status: 'active',
            joinedAt: nowIso,
            updatedAt: nowIso,
          };
          teacherStore.saveGroupMembership(gm);
          addedNewMembership = true;
        }
      }
    }

    if (addedNewMembership) {
      invite.usesCount += 1;
      invite.usages.push({
        studentId: student.id,
        studentName: student.fullName,
        studentEmail: student.email,
        usedAt: nowIso,
      });
      invite.updatedAt = nowIso;
      teacherStore.saveInviteCode(invite);

      teacherStore.addAuditLog({
        actorId: student.id,
        actorName: student.fullName,
        actorRole: student.role,
        action: 'student_joined_via_code',
        targetType: 'enrollment',
        targetId: cls.id,
        targetLabel: cls.name,
        details: `Inscription via code ${invite.code}${joinedGroupName ? ` (${joinedGroupName})` : ''}.`,
      });
    }

    res.status(201).json({
      joined: true,
      alreadyMember: !addedNewMembership,
      classId: cls.id,
      className: cls.name,
      groupId: invite.groupId,
      groupName: joinedGroupName,
    });
  });

  // Request to join an open class (requires approval by admin or assigned teacher)
  router.post(
    '/student/classes/:classId/request-join',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const student = req.user!;
      const cls = teacherStore.getClassById(req.params.classId);
      if (!cls) {
        res.status(404).json({ message: 'Classe introuvable.' });
        return;
      }
      if (cls.status !== 'active' || cls.allowJoinRequests === false) {
        res.status(403).json({
          code: 'JOIN_NOT_ALLOWED',
          message: 'Cette classe n’accepte pas les demandes d’intégration directes.',
        });
        return;
      }
      const year = teacherStore.getAcademicYearById(cls.academicYearId);
      if (year && year.status === 'closed') {
        res.status(403).json({
          code: 'ACADEMIC_YEAR_CLOSED',
          message: 'L’année académique de cette classe est clôturée.',
        });
        return;
      }
      if (isStudentEnrolledInClass(student.id, cls.id)) {
        res.status(409).json({ message: 'Tu es déjà inscrit dans cette classe.' });
        return;
      }
      const existingPending = teacherStore
        .listClassJoinRequests({ classId: cls.id, studentId: student.id, status: 'pending' });
      if (existingPending.length > 0) {
        res.status(409).json({ message: 'Une demande d’intégration est déjà en attente pour cette classe.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const groupId =
        typeof body.groupId === 'string' && body.groupId.trim() ? body.groupId.trim() : undefined;
      const message =
        typeof body.message === 'string' ? body.message.trim().slice(0, 500) : undefined;
      const nowIso = new Date().toISOString();

      const requestRecord: ClassJoinRequestRecord = {
        id: genId('jreq'),
        classId: cls.id,
        groupId,
        studentId: student.id,
        message,
        status: 'pending',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      teacherStore.saveClassJoinRequest(requestRecord);
      res.status(201).json({ request: requestRecord });
    },
  );

  router.get('/student/announcements', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const announcements = getStudentVisibleAnnouncements(req.user!.id).map((ann) => ({
      ...ann,
      className: teacherStore.getClassById(ann.classId)?.name ?? 'Classe',
    }));
    res.json({ announcements });
  });

  // =========================================================================
  // TEACHER: « MES CLASSES » (STRICTLY SCOPED TO ASSIGNED ACTIVE CLASSES/GROUPS)
  // =========================================================================

  router.get(
    '/teacher/classes',
    requireAuth,
    requireTeacherOrAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const domains = await knowledgeRepository.listDomains();
      const domainNameMap = new Map(domains.map((d) => [d.id, d.name]));
      const years = new Map(teacherStore.listAcademicYears().map((y) => [y.id, y]));

      const allClasses = teacherStore.listClasses();
      const visibleClasses =
        user.role === 'admin_principal'
          ? allClasses
          : allClasses.filter((c) => canTeacherAccessClass(user, c.id));

      const enriched = visibleClasses.map((cls) => {
        const assignment =
          user.role === 'admin_principal'
            ? null
            : getTeacherActiveAssignmentForClass(user, cls.id);
        const groups = teacherStore
          .listClassGroups(cls.id)
          .filter((g) => canTeacherAccessGroup(user, cls.id, g.id));
        const activeMembers = teacherStore.listClassMemberships({
          classId: cls.id,
          activeOnly: true,
        });
        const pendingRequests = teacherStore.listClassJoinRequests({
          classId: cls.id,
          status: 'pending',
        });

        return {
          ...cls,
          academicYearName: years.get(cls.academicYearId)?.name ?? '',
          academicYearStatus: years.get(cls.academicYearId)?.status ?? 'active',
          domainNames: cls.domainIds.map((id) => domainNameMap.get(id) ?? id),
          groupsCount: groups.length,
          groups,
          studentsCount: activeMembers.length,
          pendingRequestsCount: pendingRequests.length,
          assignmentScope: assignment
            ? {
                allGroups: assignment.allGroups,
                groupIds: assignment.groupIds,
                domainIds: assignment.domainIds,
              }
            : null,
        };
      });

      res.json({ classes: enriched });
    },
  );

  router.get(
    '/teacher/classes/:classId',
    requireAuth,
    requireTeacherOrAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const cls = teacherStore.getClassById(req.params.classId);
      if (!cls) {
        res.status(404).json({ message: 'Classe introuvable.' });
        return;
      }
      if (!canTeacherAccessClass(user, cls.id)) {
        res.status(403).json({
          code: 'FORBIDDEN_CLASS_ACCESS',
          message: 'Tu n’as pas d’affectation active sur cette classe.',
        });
        return;
      }

      const [domains, allItems] = await Promise.all([
        knowledgeRepository.listDomains(),
        teacherStore.listItems(),
      ]);
      const publishedByDomain = new Map<string, number>();
      for (const item of allItems) {
        if (isItemPublished(item)) {
          publishedByDomain.set(item.domainId, (publishedByDomain.get(item.domainId) ?? 0) + 1);
        }
      }

      const year = teacherStore.getAcademicYearById(cls.academicYearId);
      const assignment = getTeacherActiveAssignmentForClass(user, cls.id);
      const allGroups = teacherStore.listClassGroups(cls.id);
      const accessibleGroups = allGroups.filter((g) => canTeacherAccessGroup(user, cls.id, g.id));
      const accessibleGroupIds = new Set(accessibleGroups.map((g) => g.id));

      const classMemberships = teacherStore.listClassMemberships({
        classId: cls.id,
        activeOnly: true,
      });
      const groupMemberships = teacherStore.listGroupMemberships({
        classId: cls.id,
        activeOnly: true,
      });

      // If teacher is restricted to specific groups, show students in those groups
      const restrictToAssignedGroups =
        user.role === 'enseignant' && assignment && !assignment.allGroups;

      const usersById = new Map(teacherStore.listUsers().map((u) => [u.id, u]));
      const groupNameById = new Map(allGroups.map((g) => [g.id, g.name]));

      const students: StudentInClassSummary[] = [];
      for (const m of classMemberships) {
        const sUser = usersById.get(m.studentId);
        if (!sUser || !sUser.active) continue;
        const myGroupIds = groupMemberships
          .filter((gm) => gm.studentId === m.studentId && accessibleGroupIds.has(gm.groupId))
          .map((gm) => gm.groupId);
        if (restrictToAssignedGroups && myGroupIds.length === 0) continue;

        const snap = computeStudentProgressSnapshot(
          sUser.id,
          cls.domainIds,
          publishedByDomain,
        );
        students.push({
          studentId: sUser.id,
          fullName: sUser.fullName,
          email: sUser.email,
          enrollmentMethod: m.enrollmentMethod,
          joinedAt: m.joinedAt,
          groupIds: myGroupIds,
          groupNames: myGroupIds.map((gid) => groupNameById.get(gid) ?? gid),
          ...snap,
        });
      }

      const classAnalytics = await computeCollectiveAnalytics({
        cls,
        scopeType: 'class',
        scopeId: cls.id,
        scopeName: cls.name,
        studentIds: students.map((s) => s.studentId),
        domains,
      });

      const groupAnalytics = await Promise.all(
        accessibleGroups.map((g) => {
          const gStudentIds = groupMemberships
            .filter((gm) => gm.groupId === g.id)
            .map((gm) => gm.studentId);
          return computeCollectiveAnalytics({
            cls,
            scopeType: 'group',
            scopeId: g.id,
            scopeName: g.name,
            studentIds: gStudentIds,
            domains,
          });
        }),
      );

      const joinRequests = teacherStore
        .listClassJoinRequests({ classId: cls.id, status: 'pending' })
        .map((r) => {
          const u = usersById.get(r.studentId);
          return {
            ...r,
            studentName: u?.fullName ?? 'Étudiant',
            studentEmail: u?.email ?? '',
          };
        });

      const inviteCodes = teacherStore.listInviteCodes(cls.id);
      const announcements = teacherStore.listAnnouncements(cls.id);
      const classExams = teacherStore
        .listExams()
        .filter((e) => e.classId === cls.id)
        .map(({ accessCodeHash: _h, ...safe }) => ({
          ...safe,
          effectiveStatus: getEffectiveExamStatus(safe as never),
        }));

      res.json({
        classroom: {
          ...cls,
          academicYearName: year?.name ?? '',
          academicYearStatus: year?.status ?? 'active',
          domainNames: cls.domainIds.map((id) => domains.find((d) => d.id === id)?.name ?? id),
        },
        groups: accessibleGroups,
        students,
        analytics: classAnalytics,
        groupAnalytics,
        joinRequests,
        inviteCodes,
        announcements,
        exams: classExams,
      });
    },
  );

  // Teacher/Admin generates an invite code for an assigned class or group
  router.post(
    '/teacher/classes/:classId/invite-codes',
    requireAuth,
    requireTeacherOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const cls = teacherStore.getClassById(req.params.classId);
      if (!cls) {
        res.status(404).json({ message: 'Classe introuvable.' });
        return;
      }
      if (!canTeacherAccessClass(user, cls.id)) {
        res.status(403).json({ code: 'FORBIDDEN_CLASS_ACCESS', message: 'Accès non autorisé.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const groupId =
        typeof body.groupId === 'string' && body.groupId.trim() ? body.groupId.trim() : undefined;
      if (groupId && !canTeacherAccessGroup(user, cls.id, groupId)) {
        res.status(403).json({ message: 'Accès non autorisé à ce groupe.' });
        return;
      }

      const maxUsesRaw =
        body.maxUses === null || body.maxUses === undefined || body.maxUses === ''
          ? null
          : Number(body.maxUses);
      const maxUses =
        maxUsesRaw !== null && Number.isFinite(maxUsesRaw) && maxUsesRaw > 0
          ? Math.floor(maxUsesRaw)
          : null;
      const expiresAt =
        typeof body.expiresAt === 'string' && body.expiresAt.trim()
          ? body.expiresAt.trim()
          : undefined;
      const customCode =
        typeof body.customCode === 'string' && body.customCode.trim().length >= 4
          ? body.customCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24)
          : generateJoinCode();

      if (teacherStore.getInviteCodeByCode(customCode)) {
        res.status(409).json({ message: 'Ce code existe déjà. Génère un autre code.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const invite: InviteCodeRecord = {
        id: genId('inv'),
        code: customCode,
        classId: cls.id,
        groupId,
        createdById: user.id,
        createdByName: user.fullName,
        expiresAt,
        maxUses,
        usesCount: 0,
        active: true,
        usages: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      teacherStore.saveInviteCode(invite);
      teacherStore.addAuditLog({
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        action: 'invite_code_created',
        targetType: 'invite_code',
        targetId: invite.id,
        targetLabel: `${invite.code} (${cls.name})`,
      });
      res.status(201).json({ inviteCode: invite });
    },
  );

  router.post(
    '/teacher/invite-codes/:codeId/deactivate',
    requireAuth,
    requireTeacherOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const invite = teacherStore.getInviteCodeById(req.params.codeId);
      if (!invite) {
        res.status(404).json({ message: 'Code introuvable.' });
        return;
      }
      if (!canTeacherAccessClass(req.user!, invite.classId)) {
        res.status(403).json({ message: 'Accès non autorisé.' });
        return;
      }
      const nextActive = req.body?.active === true ? true : false;
      invite.active = nextActive;
      invite.updatedAt = new Date().toISOString();
      teacherStore.saveInviteCode(invite);
      res.json({ inviteCode: invite });
    },
  );

  // Teacher/Admin reviews a student join request
  router.post(
    '/teacher/classes/:classId/join-requests/:reqId/review',
    requireAuth,
    requireTeacherOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const cls = teacherStore.getClassById(req.params.classId);
      if (!cls || !canTeacherAccessClass(user, cls.id)) {
        res.status(403).json({ message: 'Accès non autorisé à cette classe.' });
        return;
      }
      const jreq = teacherStore.getClassJoinRequestById(req.params.reqId);
      if (!jreq || jreq.classId !== cls.id) {
        res.status(404).json({ message: 'Demande introuvable.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const decision = body.decision === 'reject' ? 'rejected' : 'approved';
      const nowIso = new Date().toISOString();

      jreq.status = decision;
      jreq.reviewedBy = user.id;
      jreq.reviewedByName = user.fullName;
      jreq.reviewedAt = nowIso;
      jreq.rejectionReason =
        decision === 'rejected' && typeof body.rejectionReason === 'string'
          ? body.rejectionReason.trim().slice(0, 300)
          : undefined;
      jreq.updatedAt = nowIso;
      teacherStore.saveClassJoinRequest(jreq);

      if (decision === 'approved') {
        const existing = teacherStore
          .listClassMemberships({ classId: cls.id, studentId: jreq.studentId })
          .find((m) => m.status === 'active');
        if (!existing) {
          teacherStore.saveClassMembership({
            id: genId('clm'),
            classId: cls.id,
            studentId: jreq.studentId,
            enrollmentMethod: 'join_request',
            status: 'active',
            joinedAt: nowIso,
            updatedAt: nowIso,
          });
        }
        if (jreq.groupId) {
          const existingG = teacherStore
            .listGroupMemberships({ groupId: jreq.groupId, studentId: jreq.studentId })
            .find((g) => g.status === 'active');
          if (!existingG) {
            teacherStore.saveGroupMembership({
              id: genId('grm'),
              classId: cls.id,
              groupId: jreq.groupId,
              studentId: jreq.studentId,
              status: 'active',
              joinedAt: nowIso,
              updatedAt: nowIso,
            });
          }
        }
      }

      res.json({ request: jreq });
    },
  );

  // Teacher/Admin publishes an announcement targeted to a class or specific groups
  router.post(
    '/teacher/classes/:classId/announcements',
    requireAuth,
    requireTeacherOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const cls = teacherStore.getClassById(req.params.classId);
      if (!cls) {
        res.status(404).json({ message: 'Classe introuvable.' });
        return;
      }
      if (!canTeacherAccessClass(user, cls.id)) {
        res.status(403).json({
          code: 'FORBIDDEN_CLASS_ACCESS',
          message: 'Tu ne peux pas publier d’annonce pour une classe non attribuée.',
        });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 180) : '';
      const content = typeof body.content === 'string' ? body.content.trim().slice(0, 5000) : '';
      const rawCat = typeof body.category === 'string' ? body.category : 'cours';
      const category: AnnouncementCategory = ALLOWED_ANN_CATEGORIES.has(
        rawCat as AnnouncementCategory,
      )
        ? (rawCat as AnnouncementCategory)
        : 'cours';

      if (!title || !content) {
        res.status(400).json({ message: 'Le titre et le contenu de l’annonce sont requis.' });
        return;
      }

      const groupIds = Array.isArray(body.groupIds)
        ? body.groupIds.filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
        : [];
      for (const gid of groupIds) {
        if (!canTeacherAccessGroup(user, cls.id, gid)) {
          res.status(403).json({ message: 'Tu n’es pas affecté à un des groupes ciblés.' });
          return;
        }
      }

      const nowIso = new Date().toISOString();
      const publishedAt =
        typeof body.publishedAt === 'string' && body.publishedAt.trim()
          ? body.publishedAt.trim()
          : nowIso;
      const expiresAt =
        typeof body.expiresAt === 'string' && body.expiresAt.trim()
          ? body.expiresAt.trim()
          : undefined;

      const ann: ClassAnnouncementRecord = {
        id: genId('ann'),
        title,
        content,
        category,
        classId: cls.id,
        groupIds,
        authorId: user.id,
        authorName: user.fullName,
        authorRole: user.role,
        publishedAt,
        expiresAt,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      teacherStore.saveAnnouncement(ann);
      teacherStore.addAuditLog({
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        action: 'announcement_published',
        targetType: 'announcement',
        targetId: ann.id,
        targetLabel: `${cls.name} — ${ann.title}`,
      });
      res.status(201).json({ announcement: ann });
    },
  );

  router.delete(
    '/teacher/announcements/:annId',
    requireAuth,
    requireTeacherOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const ann = teacherStore.getAnnouncementById(req.params.annId);
      if (!ann) {
        res.status(404).json({ message: 'Annonce introuvable.' });
        return;
      }
      if (
        req.user!.role !== 'admin_principal' &&
        (ann.authorId !== req.user!.id || !canTeacherAccessClass(req.user!, ann.classId))
      ) {
        res.status(403).json({ message: 'Tu ne peux supprimer que tes propres annonces.' });
        return;
      }
      teacherStore.deleteAnnouncement(ann.id);
      res.json({ ok: true });
    },
  );

  // Teacher/Admin manages groups/members within assigned class
  router.post(
    '/teacher/classes/:classId/groups/:groupId/members',
    requireAuth,
    requireTeacherOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const cls = teacherStore.getClassById(req.params.classId);
      const grp = teacherStore.getClassGroupById(req.params.groupId);
      if (!cls || !grp || grp.classId !== cls.id) {
        res.status(404).json({ message: 'Classe ou groupe introuvable.' });
        return;
      }
      if (!canTeacherAccessGroup(user, cls.id, grp.id)) {
        res.status(403).json({ message: 'Accès non autorisé à ce groupe.' });
        return;
      }
      const studentId = typeof req.body?.studentId === 'string' ? req.body.studentId.trim() : '';
      if (!studentId || !isStudentEnrolledInClass(studentId, cls.id)) {
        res.status(400).json({ message: 'Cet étudiant doit d’abord être inscrit dans la classe.' });
        return;
      }
      const existing = teacherStore
        .listGroupMemberships({ groupId: grp.id, studentId })
        .find((m) => m.status === 'active');
      if (existing) {
        res.json({ membership: existing, alreadyMember: true });
        return;
      }
      const nowIso = new Date().toISOString();
      const gm: GroupMembershipRecord = {
        id: genId('grm'),
        classId: cls.id,
        groupId: grp.id,
        studentId,
        status: 'active',
        joinedAt: nowIso,
        updatedAt: nowIso,
      };
      teacherStore.saveGroupMembership(gm);
      res.status(201).json({ membership: gm });
    },
  );

  router.delete(
    '/teacher/classes/:classId/groups/:groupId/members/:studentId',
    requireAuth,
    requireTeacherOrAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const cls = teacherStore.getClassById(req.params.classId);
      const grp = teacherStore.getClassGroupById(req.params.groupId);
      if (!cls || !grp || grp.classId !== cls.id) {
        res.status(404).json({ message: 'Classe ou groupe introuvable.' });
        return;
      }
      if (!canTeacherAccessGroup(user, cls.id, grp.id)) {
        res.status(403).json({ message: 'Accès non autorisé à ce groupe.' });
        return;
      }
      const list = teacherStore.listGroupMemberships({
        groupId: grp.id,
        studentId: req.params.studentId,
        activeOnly: true,
      });
      if (list.length === 0) {
        res.status(404).json({ message: 'Membre du groupe introuvable.' });
        return;
      }
      const nowIso = new Date().toISOString();
      for (const gm of list) {
        gm.status = 'removed';
        gm.updatedAt = nowIso;
        teacherStore.saveGroupMembership(gm);
      }
      res.json({ ok: true });
    },
  );

  // Export collective class results (CSV or JSON)
  router.get(
    '/teacher/classes/:classId/export',
    requireAuth,
    requireTeacherOrAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const cls = teacherStore.getClassById(req.params.classId);
      if (!cls) {
        res.status(404).json({ message: 'Classe introuvable.' });
        return;
      }
      if (!canTeacherAccessClass(user, cls.id)) {
        res.status(403).json({ message: 'Accès non autorisé à cette classe.' });
        return;
      }

      const [domains, allItems] = await Promise.all([
        knowledgeRepository.listDomains(),
        teacherStore.listItems(),
      ]);
      const publishedByDomain = new Map<string, number>();
      for (const item of allItems) {
        if (isItemPublished(item)) {
          publishedByDomain.set(item.domainId, (publishedByDomain.get(item.domainId) ?? 0) + 1);
        }
      }

      const memberships = teacherStore.listClassMemberships({ classId: cls.id, activeOnly: true });
      const groupMemberships = teacherStore.listGroupMemberships({ classId: cls.id, activeOnly: true });
      const groupsById = new Map(teacherStore.listClassGroups(cls.id).map((g) => [g.id, g.name]));
      const usersById = new Map(teacherStore.listUsers().map((u) => [u.id, u]));

      const rows = memberships
        .map((m) => {
          const u = usersById.get(m.studentId);
          if (!u) return null;
          const snap = computeStudentProgressSnapshot(u.id, cls.domainIds, publishedByDomain);
          const gNames = groupMemberships
            .filter((gm) => gm.studentId === u.id)
            .map((gm) => groupsById.get(gm.groupId) ?? gm.groupId);
          return {
            studentId: u.id,
            fullName: u.fullName,
            email: u.email,
            groups: gNames.join(', '),
            enrollmentMethod: m.enrollmentMethod,
            revisionsCount: snap.revisionsCount,
            exercisesCount: snap.exercisesCount,
            examAttemptsCount: snap.examAttemptsCount,
            averageScorePct: snap.averageScorePct ?? 'N/A',
            progressionPct: snap.progressionPct,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const format = req.query.format === 'json' ? 'json' : 'csv';
      if (format === 'json') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="classe-${cls.id}.json"`);
        res.send(JSON.stringify({ classId: cls.id, className: cls.name, students: rows }, null, 2));
        return;
      }

      const escapeCsv = (val: unknown) => {
        const s = String(val ?? '');
        return s.includes(';') || s.includes('"') || s.includes('\n')
          ? `"${s.replace(/"/g, '""')}"`
          : s;
      };
      const headers = [
        'ID Étudiant',
        'Nom complet',
        'Email',
        'Groupes',
        'Méthode inscription',
        'Révisions',
        'Exercices',
        'Examens passés',
        'Moyenne (%)',
        'Progression (%)',
      ];
      const csvRows = rows.map((r) =>
        [
          r.studentId,
          r.fullName,
          r.email,
          r.groups,
          r.enrollmentMethod,
          r.revisionsCount,
          r.exercisesCount,
          r.examAttemptsCount,
          r.averageScorePct,
          r.progressionPct,
        ]
          .map(escapeCsv)
          .join(';'),
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="classe-${cls.id}.csv"`);
      res.send('\uFEFF' + [headers.join(';'), ...csvRows].join('\n'));
    },
  );

  // =========================================================================
  // ADMIN ONLY: ACADEMIC YEARS, CLASSES, GROUPS, ENROLLMENTS & ASSIGNMENTS
  // =========================================================================

  // Academic Years
  router.get('/admin/academic-years', requireAuth, requireAdmin, (_req, res: Response) => {
    const years = teacherStore.listAcademicYears().map((y) => ({
      ...y,
      classesCount: teacherStore.listClasses().filter((c) => c.academicYearId === y.id).length,
    }));
    res.json({ academicYears: years });
  });

  router.post(
    '/admin/academic-years',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
      const startDate = typeof body.startDate === 'string' ? body.startDate.trim() : '';
      const endDate = typeof body.endDate === 'string' ? body.endDate.trim() : '';
      if (!name || !startDate || !endDate) {
        res.status(400).json({ message: 'Nom et période (début/fin) obligatoires.' });
        return;
      }
      if (teacherStore.listAcademicYears().some((y) => y.name.toLowerCase() === name.toLowerCase())) {
        res.status(409).json({ message: 'Cette année académique existe déjà.' });
        return;
      }
      const nowIso = new Date().toISOString();
      const year: AcademicYearRecord = {
        id: genId('ayr'),
        name,
        startDate,
        endDate,
        status: 'active',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      teacherStore.saveAcademicYear(year);
      teacherStore.addAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        action: 'academic_year_created',
        targetType: 'academic_year',
        targetId: year.id,
        targetLabel: year.name,
      });
      res.status(201).json({ academicYear: year });
    },
  );

  router.post(
    '/admin/academic-years/:yearId/close',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const year = teacherStore.getAcademicYearById(req.params.yearId);
      if (!year) {
        res.status(404).json({ message: 'Année académique introuvable.' });
        return;
      }
      const archiveClasses = req.body?.archiveClasses !== false;
      const nowIso = new Date().toISOString();
      year.status = 'closed';
      year.closedAt = nowIso;
      year.closedBy = req.user!.fullName;
      year.updatedAt = nowIso;
      teacherStore.saveAcademicYear(year);

      let archivedCount = 0;
      if (archiveClasses) {
        for (const cls of teacherStore.listClasses()) {
          if (cls.academicYearId === year.id && cls.status === 'active') {
            cls.status = 'archived';
            cls.archivedAt = nowIso;
            cls.updatedAt = nowIso;
            teacherStore.saveClass(cls);
            archivedCount += 1;
          }
        }
      }

      // IMPORTANT: Never delete examAttempts, exams, studentAttempts, revisions, or announcements!
      teacherStore.addAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        action: 'academic_year_closed',
        targetType: 'academic_year',
        targetId: year.id,
        targetLabel: year.name,
        details: `${archivedCount} classe(s) archivée(s). Historiques et résultats préservés.`,
      });

      res.json({ academicYear: year, archivedClassesCount: archivedCount });
    },
  );

  // Admin Classes CRUD
  router.get('/admin/classes', requireAuth, requireAdmin, async (_req, res: Response) => {
    const domains = await knowledgeRepository.listDomains();
    const domainNameMap = new Map(domains.map((d) => [d.id, d.name]));
    const years = new Map(teacherStore.listAcademicYears().map((y) => [y.id, y]));
    const users = new Map(teacherStore.listUsers().map((u) => [u.id, u]));

    const classes = teacherStore.listClasses().map((cls) => {
      const groups = teacherStore.listClassGroups(cls.id);
      const members = teacherStore.listClassMemberships({ classId: cls.id, activeOnly: true });
      const assignments = teacherStore.listTeacherAssignments({ classId: cls.id });
      return {
        ...cls,
        academicYearName: years.get(cls.academicYearId)?.name ?? '',
        academicYearStatus: years.get(cls.academicYearId)?.status ?? 'active',
        domainNames: cls.domainIds.map((id) => domainNameMap.get(id) ?? id),
        groups,
        studentsCount: members.length,
        teachers: assignments.map((a) => ({
          assignmentId: a.id,
          teacherId: a.teacherId,
          fullName: users.get(a.teacherId)?.fullName ?? 'Enseignant',
          status: a.status,
        })),
      };
    });
    res.json({ classes });
  });

  router.post(
    '/admin/classes',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 140) : '';
      const description =
        typeof body.description === 'string' ? body.description.trim().slice(0, 1000) : '';
      const studyLevel =
        typeof body.studyLevel === 'string' ? body.studyLevel.trim().slice(0, 80) : '';
      let academicYearId =
        typeof body.academicYearId === 'string' ? body.academicYearId.trim() : '';

      if (!name || !studyLevel) {
        res.status(400).json({ message: 'Le nom de la classe et le niveau d’étude sont requis.' });
        return;
      }

      // If no academicYearId provided, reuse active year or create current academic year cleanly
      if (!academicYearId) {
        const activeYear = teacherStore.listAcademicYears().find((y) => y.status === 'active');
        if (activeYear) {
          academicYearId = activeYear.id;
        } else {
          const yNow = new Date().getFullYear();
          const nowIso = new Date().toISOString();
          const autoYear: AcademicYearRecord = {
            id: genId('ayr'),
            name: `${yNow}-${yNow + 1}`,
            startDate: `${yNow}-09-01`,
            endDate: `${yNow + 1}-07-31`,
            status: 'active',
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          teacherStore.saveAcademicYear(autoYear);
          academicYearId = autoYear.id;
        }
      } else if (!teacherStore.getAcademicYearById(academicYearId)) {
        res.status(404).json({ message: 'Année académique introuvable.' });
        return;
      }

      const domains = await knowledgeRepository.listDomains();
      const validDomainIds = new Set(domains.map((d) => d.id));
      const domainIds = Array.isArray(body.domainIds)
        ? body.domainIds.filter((id): id is string => typeof id === 'string' && validDomainIds.has(id))
        : [];

      const nowIso = new Date().toISOString();
      const cls: ClassroomRecord = {
        id: genId('cls'),
        name,
        description,
        studyLevel,
        academicYearId,
        domainIds,
        allowJoinRequests: body.allowJoinRequests !== false,
        status: 'active',
        createdBy: req.user!.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      teacherStore.saveClass(cls);
      teacherStore.addAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        action: 'class_created',
        targetType: 'class',
        targetId: cls.id,
        targetLabel: `${cls.name} (${cls.studyLevel})`,
      });
      res.status(201).json({ classroom: cls });
    },
  );

  router.put(
    '/admin/classes/:classId',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const cls = teacherStore.getClassById(req.params.classId);
      if (!cls) {
        res.status(404).json({ message: 'Classe introuvable.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (typeof body.name === 'string' && body.name.trim()) {
        cls.name = body.name.trim().slice(0, 140);
      }
      if (typeof body.description === 'string') {
        cls.description = body.description.trim().slice(0, 1000);
      }
      if (typeof body.studyLevel === 'string' && body.studyLevel.trim()) {
        cls.studyLevel = body.studyLevel.trim().slice(0, 80);
      }
      if (typeof body.academicYearId === 'string' && teacherStore.getAcademicYearById(body.academicYearId)) {
        cls.academicYearId = body.academicYearId;
      }
      if (Array.isArray(body.domainIds)) {
        const domains = await knowledgeRepository.listDomains();
        const valid = new Set(domains.map((d) => d.id));
        cls.domainIds = body.domainIds.filter(
          (id): id is string => typeof id === 'string' && valid.has(id),
        );
      }
      if (typeof body.allowJoinRequests === 'boolean') {
        cls.allowJoinRequests = body.allowJoinRequests;
      }
      if (body.status === 'archived' || body.status === 'active') {
        cls.status = body.status;
        cls.archivedAt = body.status === 'archived' ? new Date().toISOString() : undefined;
      }
      cls.updatedAt = new Date().toISOString();
      teacherStore.saveClass(cls);
      res.json({ classroom: cls });
    },
  );

  router.post(
    '/admin/classes/:classId/archive',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const cls = teacherStore.getClassById(req.params.classId);
      if (!cls) {
        res.status(404).json({ message: 'Classe introuvable.' });
        return;
      }
      const archive = req.body?.archive !== false;
      cls.status = archive ? 'archived' : 'active';
      cls.archivedAt = archive ? new Date().toISOString() : undefined;
      cls.updatedAt = new Date().toISOString();
      teacherStore.saveClass(cls);
      res.json({ classroom: cls });
    },
  );

  // Admin Groups CRUD
  router.post(
    '/admin/classes/:classId/groups',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const cls = teacherStore.getClassById(req.params.classId);
      if (!cls) {
        res.status(404).json({ message: 'Classe introuvable.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
      const description =
        typeof body.description === 'string' ? body.description.trim().slice(0, 500) : '';
      if (!name) {
        res.status(400).json({ message: 'Le nom du groupe est obligatoire.' });
        return;
      }
      const duplicate = teacherStore
        .listClassGroups(cls.id)
        .some((g) => g.name.toLowerCase() === name.toLowerCase());
      if (duplicate) {
        res.status(409).json({ message: 'Un groupe porte déjà ce nom dans cette classe.' });
        return;
      }
      const nowIso = new Date().toISOString();
      const group: ClassGroupRecord = {
        id: genId('grp'),
        classId: cls.id,
        name,
        description,
        status: 'active',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      teacherStore.saveClassGroup(group);
      teacherStore.addAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        action: 'group_created',
        targetType: 'group',
        targetId: group.id,
        targetLabel: `${cls.name} / ${group.name}`,
      });
      res.status(201).json({ group });
    },
  );

  router.put(
    '/admin/groups/:groupId',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const grp = teacherStore.getClassGroupById(req.params.groupId);
      if (!grp) {
        res.status(404).json({ message: 'Groupe introuvable.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (typeof body.name === 'string' && body.name.trim()) {
        grp.name = body.name.trim().slice(0, 100);
      }
      if (typeof body.description === 'string') {
        grp.description = body.description.trim().slice(0, 500);
      }
      if (body.status === 'archived' || body.status === 'active') {
        grp.status = body.status;
        grp.archivedAt = body.status === 'archived' ? new Date().toISOString() : undefined;
      }
      grp.updatedAt = new Date().toISOString();
      teacherStore.saveClassGroup(grp);
      res.json({ group: grp });
    },
  );

  // Admin Students Catalog & Anti-duplicate Enrollment
  router.get('/admin/students', requireAuth, requireAdmin, (_req, res: Response) => {
    const users = teacherStore
      .listUsers()
      .filter((u) => u.role === 'etudiant')
      .map((u) => {
        const classIds = teacherStore
          .listClassMemberships({ studentId: u.id, activeOnly: true })
          .map((m) => m.classId);
        return { ...u, classIds };
      });
    res.json({ students: users });
  });

  router.post(
    '/admin/classes/:classId/enroll',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const cls = teacherStore.getClassById(req.params.classId);
      if (!cls) {
        res.status(404).json({ message: 'Classe introuvable.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      let student =
        typeof body.studentId === 'string' && body.studentId.trim()
          ? teacherStore.getUserById(body.studentId.trim())
          : null;

      // Anti-duplicate: look up by email before ever creating a new student account!
      if (!student && typeof body.email === 'string' && body.email.trim()) {
        const cleanEmail = body.email.trim().toLowerCase();
        if (!isValidEmail(cleanEmail)) {
          res.status(400).json({ message: 'Adresse e-mail étudiant invalide.' });
          return;
        }
        student = teacherStore.getUserByEmail(cleanEmail);
        if (!student) {
          const fullName =
            typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 120) : '';
          const password =
            typeof body.password === 'string' && body.password.length >= 8
              ? body.password
              : crypto.randomBytes(12).toString('base64url');
          if (fullName.length < 2) {
            res.status(400).json({ message: 'Nom complet de l’étudiant requis pour créer le compte.' });
            return;
          }
          const reg = await teacherStore.registerStudent({ email: cleanEmail, fullName, password });
          student = reg.user;
        }
      }

      if (!student) {
        res.status(400).json({ message: 'Sélectionne un étudiant ou indique son e-mail.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const existing = teacherStore
        .listClassMemberships({ classId: cls.id, studentId: student.id })
        .find((m) => m.status === 'active');

      const method: EnrollmentMethod = 'admin';
      const membership: ClassMembershipRecord = existing ?? {
        id: genId('clm'),
        classId: cls.id,
        studentId: student.id,
        enrollmentMethod: method,
        status: 'active',
        joinedAt: nowIso,
        updatedAt: nowIso,
      };
      if (!existing) {
        teacherStore.saveClassMembership(membership);
      }

      const groupIds = Array.isArray(body.groupIds)
        ? body.groupIds.filter((g): g is string => typeof g === 'string')
        : [];
      for (const gid of groupIds) {
        const grp = teacherStore.getClassGroupById(gid);
        if (grp && grp.classId === cls.id) {
          const gExists = teacherStore
            .listGroupMemberships({ groupId: gid, studentId: student.id })
            .find((gm) => gm.status === 'active');
          if (!gExists) {
            teacherStore.saveGroupMembership({
              id: genId('grm'),
              classId: cls.id,
              groupId: gid,
              studentId: student.id,
              status: 'active',
              joinedAt: nowIso,
              updatedAt: nowIso,
            });
          }
        }
      }

      teacherStore.addAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        action: 'student_enrolled_by_admin',
        targetType: 'enrollment',
        targetId: cls.id,
        targetLabel: `${student.fullName} -> ${cls.name}`,
      });

      res.status(existing ? 200 : 201).json({
        student,
        membership,
        alreadyEnrolled: Boolean(existing),
      });
    },
  );

  router.delete(
    '/admin/classes/:classId/students/:studentId',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const memberships = teacherStore.listClassMemberships({
        classId: req.params.classId,
        studentId: req.params.studentId,
        activeOnly: true,
      });
      if (memberships.length === 0) {
        res.status(404).json({ message: 'Inscription introuvable.' });
        return;
      }
      const nowIso = new Date().toISOString();
      for (const m of memberships) {
        m.status = 'removed';
        m.updatedAt = nowIso;
        teacherStore.saveClassMembership(m);
      }
      for (const gm of teacherStore.listGroupMemberships({
        classId: req.params.classId,
        studentId: req.params.studentId,
        activeOnly: true,
      })) {
        gm.status = 'removed';
        gm.updatedAt = nowIso;
        teacherStore.saveGroupMembership(gm);
      }
      res.json({ ok: true });
    },
  );

  router.post(
    '/admin/groups/:groupId/members',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const grp = teacherStore.getClassGroupById(req.params.groupId);
      if (!grp) {
        res.status(404).json({ message: 'Groupe introuvable.' });
        return;
      }
      const studentId = typeof req.body?.studentId === 'string' ? req.body.studentId.trim() : '';
      if (!studentId || !teacherStore.getUserById(studentId)) {
        res.status(404).json({ message: 'Étudiant introuvable.' });
        return;
      }
      const nowIso = new Date().toISOString();
      if (!isStudentEnrolledInClass(studentId, grp.classId)) {
        teacherStore.saveClassMembership({
          id: genId('clm'),
          classId: grp.classId,
          studentId,
          enrollmentMethod: 'admin',
          status: 'active',
          joinedAt: nowIso,
          updatedAt: nowIso,
        });
      }
      const existing = teacherStore
        .listGroupMemberships({ groupId: grp.id, studentId })
        .find((m) => m.status === 'active');
      if (existing) {
        res.json({ membership: existing, alreadyMember: true });
        return;
      }
      const gm: GroupMembershipRecord = {
        id: genId('grm'),
        classId: grp.classId,
        groupId: grp.id,
        studentId,
        status: 'active',
        joinedAt: nowIso,
        updatedAt: nowIso,
      };
      teacherStore.saveGroupMembership(gm);
      res.status(201).json({ membership: gm });
    },
  );

  router.delete(
    '/admin/groups/:groupId/members/:studentId',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const list = teacherStore.listGroupMemberships({
        groupId: req.params.groupId,
        studentId: req.params.studentId,
        activeOnly: true,
      });
      if (list.length === 0) {
        res.status(404).json({ message: 'Membre du groupe introuvable.' });
        return;
      }
      const nowIso = new Date().toISOString();
      for (const gm of list) {
        gm.status = 'removed';
        gm.updatedAt = nowIso;
        teacherStore.saveGroupMembership(gm);
      }
      res.json({ ok: true });
    },
  );

  // Admin Teacher Assignments
  router.get('/admin/assignments', requireAuth, requireAdmin, async (_req, res: Response) => {
    const domains = await knowledgeRepository.listDomains();
    const domainNames = new Map(domains.map((d) => [d.id, d.name]));
    const users = new Map(teacherStore.listUsers().map((u) => [u.id, u]));
    const classes = new Map(teacherStore.listClasses().map((c) => [c.id, c]));
    const groups = new Map(teacherStore.listClassGroups().map((g) => [g.id, g]));

    const list = teacherStore.listTeacherAssignments().map((a) => ({
      ...a,
      teacherName: users.get(a.teacherId)?.fullName ?? 'Enseignant',
      teacherEmail: users.get(a.teacherId)?.email ?? '',
      className: classes.get(a.classId)?.name ?? 'Classe',
      groupNames: a.allGroups
        ? ['Toute la classe']
        : a.groupIds.map((gid) => groups.get(gid)?.name ?? gid),
      domainNames: a.domainIds.map((did) => domainNames.get(did) ?? did),
    }));
    res.json({ assignments: list });
  });

  router.post(
    '/admin/assignments',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const teacherId = typeof body.teacherId === 'string' ? body.teacherId.trim() : '';
      const classId = typeof body.classId === 'string' ? body.classId.trim() : '';
      const teacher = teacherStore.getUserById(teacherId);
      const cls = teacherStore.getClassById(classId);

      if (!teacher || (teacher.role !== 'enseignant' && teacher.role !== 'admin_principal')) {
        res.status(404).json({ message: 'Enseignant introuvable.' });
        return;
      }
      if (!cls) {
        res.status(404).json({ message: 'Classe introuvable.' });
        return;
      }

      const groupIds = Array.isArray(body.groupIds)
        ? body.groupIds.filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
        : [];
      const allGroups = body.allGroups === true || groupIds.length === 0;
      const domainIds = Array.isArray(body.domainIds)
        ? body.domainIds.filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
        : cls.domainIds;

      const existing = teacherStore.listTeacherAssignments({ teacherId, classId })[0];
      const nowIso = new Date().toISOString();
      const assignment: TeacherClassAssignmentRecord = existing
        ? {
            ...existing,
            allGroups,
            groupIds,
            domainIds,
            status: 'active',
            suspendedReason: undefined,
            updatedAt: nowIso,
          }
        : {
            id: genId('asn'),
            teacherId,
            classId,
            allGroups,
            groupIds,
            domainIds,
            status: 'active',
            assignedBy: req.user!.id,
            createdAt: nowIso,
            updatedAt: nowIso,
          };

      teacherStore.saveTeacherAssignment(assignment);
      teacherStore.addAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.role,
        action: 'teacher_assigned_to_class',
        targetType: 'class',
        targetId: cls.id,
        targetLabel: `${teacher.fullName} -> ${cls.name}`,
      });
      res.status(201).json({ assignment });
    },
  );

  router.put(
    '/admin/assignments/:assignmentId',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const assignment = teacherStore.getTeacherAssignmentById(req.params.assignmentId);
      if (!assignment) {
        res.status(404).json({ message: 'Affectation introuvable.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (typeof body.allGroups === 'boolean') assignment.allGroups = body.allGroups;
      if (Array.isArray(body.groupIds)) {
        assignment.groupIds = body.groupIds.filter((g): g is string => typeof g === 'string');
      }
      if (Array.isArray(body.domainIds)) {
        assignment.domainIds = body.domainIds.filter((d): d is string => typeof d === 'string');
      }
      if (body.status === 'active' || body.status === 'suspended') {
        assignment.status = body.status;
        assignment.suspendedReason =
          body.status === 'suspended' && typeof body.suspendedReason === 'string'
            ? body.suspendedReason.trim().slice(0, 300)
            : undefined;
      }
      assignment.updatedAt = new Date().toISOString();
      teacherStore.saveTeacherAssignment(assignment);
      res.json({ assignment });
    },
  );

  router.delete(
    '/admin/assignments/:assignmentId',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const ok = teacherStore.deleteTeacherAssignment(req.params.assignmentId);
      if (!ok) {
        res.status(404).json({ message: 'Affectation introuvable.' });
        return;
      }
      res.json({ ok: true });
    },
  );

  // Admin General Pedagogical Overview
  router.get('/admin/pedagogical-overview', requireAuth, requireAdmin, async (_req, res: Response) => {
    const domains = await knowledgeRepository.listDomains();
    const classes = teacherStore.listClasses();
    const activeClasses = classes.filter((c) => c.status === 'active');
    const groups = teacherStore.listClassGroups();
    const years = teacherStore.listAcademicYears();
    const students = teacherStore.listUsers().filter((u) => u.role === 'etudiant' && u.active);
    const teachers = teacherStore.listUsers().filter((u) => u.role === 'enseignant' && u.active);
    const exams = teacherStore.listExams().filter((e) => e.mode === 'official');
    const completedExamAttempts = teacherStore
      .listExamAttempts()
      .filter((a) => a.status !== 'in_progress');
    const avgExamScore =
      completedExamAttempts.length > 0
        ? Math.round(
            (completedExamAttempts.reduce((acc, a) => acc + a.percentage, 0) /
              completedExamAttempts.length) *
              10,
          ) / 10
        : null;

    const classSummaries = await Promise.all(
      activeClasses.slice(0, 20).map((cls) => {
        const memberIds = teacherStore
          .listClassMemberships({ classId: cls.id, activeOnly: true })
          .map((m) => m.studentId);
        return computeCollectiveAnalytics({
          cls,
          scopeType: 'class',
          scopeId: cls.id,
          scopeName: cls.name,
          studentIds: memberIds,
          domains,
        });
      }),
    );

    res.json({
      totals: {
        academicYearsCount: years.length,
        activeAcademicYearsCount: years.filter((y) => y.status === 'active').length,
        classesCount: classes.length,
        activeClassesCount: activeClasses.length,
        archivedClassesCount: classes.filter((c) => c.status === 'archived').length,
        groupsCount: groups.length,
        studentsCount: students.length,
        teachersCount: teachers.length,
        officialExamsCount: exams.length,
        completedExamAttemptsCount: completedExamAttempts.length,
        generalExamAveragePct: avgExamScore,
      },
      classSummaries,
    });
  });

  return router;
}
