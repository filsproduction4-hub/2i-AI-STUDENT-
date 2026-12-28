import { isItemPublished } from '../knowledge/searchIndex.ts';
import type { DomainNode } from '../knowledge/types.ts';
import { teacherStore } from '../teacher/store.ts';
import type {
  ClassAnnouncementRecord,
  ClassroomRecord,
  ExamAttempt,
  ExamDefinition,
  PublicUser,
  TeacherClassAssignmentRecord,
} from '../teacher/types.ts';

export interface DomainCollectiveMetric {
  domainId: string;
  domainName: string;
  averageScorePct: number | null;
  evaluationsCount: number;
}

export interface CollectiveAnalytics {
  scopeType: 'class' | 'group';
  scopeId: string;
  scopeName: string;
  enrolledStudentsCount: number;
  activeStudentsCount: number;
  generalAveragePct: number | null;
  examAveragePct: number | null;
  examPassRatePct: number | null;
  completedExamsCount: number;
  exercisesCount: number;
  exerciseSuccessRatePct: number | null;
  averageProgressionPct: number;
  bestMasteredDomains: DomainCollectiveMetric[];
  domainsToReinforce: DomainCollectiveMetric[];
}

export interface StudentInClassSummary {
  studentId: string;
  fullName: string;
  email: string;
  enrollmentMethod: string;
  joinedAt: string;
  groupIds: string[];
  groupNames: string[];
  revisionsCount: number;
  exercisesCount: number;
  examAttemptsCount: number;
  averageScorePct: number | null;
  progressionPct: number;
  lastActivityAt: string | null;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function getTeacherActiveAssignmentForClass(
  user: PublicUser,
  classId: string,
): TeacherClassAssignmentRecord | null {
  const assignments = teacherStore.listTeacherAssignments({
    teacherId: user.id,
    classId,
    activeOnly: true,
  });
  return assignments[0] ?? null;
}

export function canTeacherAccessClass(user: PublicUser, classId: string): boolean {
  if (user.role === 'admin_principal') return true;
  if (user.role !== 'enseignant') return false;
  return Boolean(getTeacherActiveAssignmentForClass(user, classId));
}

export function canTeacherAccessGroup(
  user: PublicUser,
  classId: string,
  groupId: string,
): boolean {
  if (user.role === 'admin_principal') return true;
  if (user.role !== 'enseignant') return false;
  const assignment = getTeacherActiveAssignmentForClass(user, classId);
  if (!assignment) return false;
  return assignment.allGroups || assignment.groupIds.includes(groupId);
}

export function isStudentEnrolledInClass(studentId: string, classId: string): boolean {
  return teacherStore
    .listClassMemberships({ classId, studentId, activeOnly: true })
    .some((m) => m.status === 'active');
}

export function isStudentEnrolledInGroup(studentId: string, groupId: string): boolean {
  return teacherStore
    .listGroupMemberships({ groupId, studentId, activeOnly: true })
    .some((m) => m.status === 'active');
}

export function getStudentVisibleAnnouncements(
  studentId: string,
  nowMs = Date.now(),
): ClassAnnouncementRecord[] {
  const classMemberships = teacherStore.listClassMemberships({ studentId, activeOnly: true });
  const enrolledClassIds = new Set(classMemberships.map((m) => m.classId));
  if (enrolledClassIds.size === 0) return [];

  const groupMemberships = teacherStore.listGroupMemberships({ studentId, activeOnly: true });
  const enrolledGroupIds = new Set(groupMemberships.map((m) => m.groupId));

  return teacherStore.listAnnouncements().filter((ann) => {
    if (!enrolledClassIds.has(ann.classId)) return false;
    const pubMs = new Date(ann.publishedAt).getTime();
    if (Number.isFinite(pubMs) && pubMs > nowMs) return false;
    if (ann.expiresAt) {
      const expMs = new Date(ann.expiresAt).getTime();
      if (Number.isFinite(expMs) && expMs <= nowMs) return false;
    }
    if (Array.isArray(ann.groupIds) && ann.groupIds.length > 0) {
      return ann.groupIds.some((gid) => enrolledGroupIds.has(gid));
    }
    return true;
  });
}

export function canStudentAccessExamByClassScope(
  exam: ExamDefinition,
  student: PublicUser | null,
): boolean {
  if (exam.mode === 'personal') {
    return !exam.ownerStudentId || (Boolean(student) && exam.ownerStudentId === student!.id);
  }
  const scope = exam.visibilityScope ?? 'public';
  if (scope === 'public') return true;
  if (!student) return false;
  if (student.role === 'admin_principal') return true;
  if (student.role === 'enseignant' && exam.authorId === student.id) return true;

  if (scope === 'class') {
    return Boolean(exam.classId && isStudentEnrolledInClass(student.id, exam.classId));
  }
  if (scope === 'group') {
    return Boolean(
      exam.classId &&
        exam.groupId &&
        isStudentEnrolledInClass(student.id, exam.classId) &&
        isStudentEnrolledInGroup(student.id, exam.groupId),
    );
  }
  if (scope === 'selected_students') {
    const allowed = Array.isArray(exam.allowedStudentIds) ? exam.allowedStudentIds : [];
    const listed = allowed.includes(student.id);
    if (!listed) return false;
    if (exam.classId) {
      return isStudentEnrolledInClass(student.id, exam.classId);
    }
    return true;
  }
  return true;
}

export function computeStudentProgressSnapshot(
  studentId: string,
  clsDomainIds: string[],
  publishedCountByDomain: Map<string, number>,
): {
  revisionsCount: number;
  exercisesCount: number;
  examAttemptsCount: number;
  averageScorePct: number | null;
  progressionPct: number;
  lastActivityAt: string | null;
} {
  const revisions = teacherStore.listStudentRevisions(studentId);
  const attempts = teacherStore.listStudentExerciseAttempts(studentId);
  const examAttempts = teacherStore
    .listExamAttempts({ studentId })
    .filter((a) => a.status !== 'in_progress');

  const evaluatedEx = attempts.filter((a) => a.verdict !== 'unverifiable');
  const exCorrect = evaluatedEx.filter((a) => a.verdict === 'correct').length;
  const exPartial = evaluatedEx.filter((a) => a.verdict === 'partial').length;

  const scorePoints: number[] = [];
  for (const ea of examAttempts) scorePoints.push(ea.percentage);
  if (evaluatedEx.length > 0) {
    scorePoints.push(((exCorrect + exPartial * 0.5) / evaluatedEx.length) * 100);
  }
  const averageScorePct =
    scorePoints.length > 0
      ? round1(scorePoints.reduce((a, b) => a + b, 0) / scorePoints.length)
      : null;

  // Progression computed strictly from real revised + practiced distinct published knowledge items
  const domainSet = new Set(clsDomainIds);
  let totalPublishedInClass = 0;
  for (const dId of domainSet) {
    totalPublishedInClass += publishedCountByDomain.get(dId) ?? 0;
  }

  const touchedKnowledgeIds = new Set<string>();
  for (const r of revisions) {
    if (domainSet.size === 0 || domainSet.has(r.domainId)) {
      touchedKnowledgeIds.add(r.knowledgeId);
    }
  }
  for (const a of attempts) {
    if (domainSet.size === 0 || domainSet.has(a.domainId)) {
      for (const kid of a.sourceKnowledgeIds) touchedKnowledgeIds.add(kid);
    }
  }

  let progressionPct = 0;
  if (totalPublishedInClass > 0) {
    progressionPct = Math.min(
      100,
      Math.round((touchedKnowledgeIds.size / totalPublishedInClass) * 100),
    );
  } else if (examAttempts.length > 0 || attempts.length > 0 || revisions.length > 0) {
    progressionPct = Math.min(
      100,
      revisions.length * 10 + attempts.length * 5 + examAttempts.length * 15,
    );
  }

  const dates = [
    ...revisions.map((r) => r.createdAt),
    ...attempts.map((a) => a.createdAt),
    ...examAttempts.map((e) => e.submittedAt ?? e.updatedAt),
  ].sort((a, b) => b.localeCompare(a));

  return {
    revisionsCount: revisions.length,
    exercisesCount: attempts.length,
    examAttemptsCount: examAttempts.length,
    averageScorePct,
    progressionPct,
    lastActivityAt: dates[0] ?? null,
  };
}

export async function computeCollectiveAnalytics(params: {
  cls: ClassroomRecord;
  scopeType: 'class' | 'group';
  scopeId: string;
  scopeName: string;
  studentIds: string[];
  domains: DomainNode[];
}): Promise<CollectiveAnalytics> {
  const { cls, scopeType, scopeId, scopeName, studentIds, domains } = params;
  const studentSet = new Set(studentIds);
  const allKnowledge = await teacherStore.listItems();
  const publishedByDomain = new Map<string, number>();
  for (const k of allKnowledge) {
    if (isItemPublished(k)) {
      publishedByDomain.set(k.domainId, (publishedByDomain.get(k.domainId) ?? 0) + 1);
    }
  }

  const domainNameById = new Map(domains.map((d) => [d.id, d.name]));
  const allExams = teacherStore.listExams();
  const examById = new Map(allExams.map((e) => [e.id, e]));

  const relevantExamsFilter = (att: ExamAttempt) => {
    if (!studentSet.has(att.studentId)) return false;
    if (att.status === 'in_progress') return false;
    const exam = examById.get(att.examId);
    if (!exam) return false;
    // Include official exams linked to this class/group or class domains, plus completed personal exams in class domains
    if (exam.classId && exam.classId !== cls.id) return false;
    if (scopeType === 'group' && exam.groupId && exam.groupId !== scopeId) return false;
    return true;
  };

  const examAttempts = teacherStore.listExamAttempts().filter(relevantExamsFilter);
  const exerciseAttempts = teacherStore
    .listStudentExerciseAttempts()
    .filter((a) => studentSet.has(a.studentId));
  const revisions = teacherStore
    .listStudentRevisions()
    .filter((r) => studentSet.has(r.studentId));

  const activeStudents = new Set<string>();
  for (const a of examAttempts) activeStudents.add(a.studentId);
  for (const a of exerciseAttempts) activeStudents.add(a.studentId);
  for (const r of revisions) activeStudents.add(r.studentId);

  const examAveragePct =
    examAttempts.length > 0
      ? round1(
          examAttempts.reduce((acc, a) => acc + a.percentage, 0) / examAttempts.length,
        )
      : null;

  let passedCount = 0;
  for (const a of examAttempts) {
    const threshold = examById.get(a.examId)?.passingScorePct ?? 50;
    if (a.percentage >= threshold) passedCount += 1;
  }
  const examPassRatePct =
    examAttempts.length > 0 ? round1((passedCount / examAttempts.length) * 100) : null;

  const evaluatedEx = exerciseAttempts.filter((a) => a.verdict !== 'unverifiable');
  const exScoreSum = evaluatedEx.reduce(
    (acc, a) => acc + (a.verdict === 'correct' ? 100 : a.verdict === 'partial' ? 50 : 0),
    0,
  );
  const exerciseSuccessRatePct =
    evaluatedEx.length > 0 ? round1(exScoreSum / evaluatedEx.length) : null;

  // General average combines real exam percentages and evaluated exercises (strictly from real records)
  const combinedScores: number[] = examAttempts.map((a) => a.percentage);
  for (const a of evaluatedEx) {
    combinedScores.push(a.verdict === 'correct' ? 100 : a.verdict === 'partial' ? 50 : 0);
  }
  const generalAveragePct =
    combinedScores.length > 0
      ? round1(combinedScores.reduce((x, y) => x + y, 0) / combinedScores.length)
      : null;

  // Progression average across enrolled students
  let totalProgress = 0;
  for (const sid of studentIds) {
    const snap = computeStudentProgressSnapshot(sid, cls.domainIds, publishedByDomain);
    totalProgress += snap.progressionPct;
  }
  const averageProgressionPct =
    studentIds.length > 0 ? round1(totalProgress / studentIds.length) : 0;

  // Domain breakdown from real evaluations
  const domainScores = new Map<string, number[]>();
  for (const dId of cls.domainIds) {
    domainScores.set(dId, []);
  }
  for (const ea of examAttempts) {
    const list = domainScores.get(ea.domainId) ?? [];
    list.push(ea.percentage);
    domainScores.set(ea.domainId, list);
  }
  for (const ex of evaluatedEx) {
    const list = domainScores.get(ex.domainId) ?? [];
    list.push(ex.verdict === 'correct' ? 100 : ex.verdict === 'partial' ? 50 : 0);
    domainScores.set(ex.domainId, list);
  }

  const domainMetrics: DomainCollectiveMetric[] = Array.from(domainScores.entries())
    .map(([domainId, scores]) => ({
      domainId,
      domainName: domainNameById.get(domainId) ?? domainId,
      averageScorePct:
        scores.length > 0
          ? round1(scores.reduce((a, b) => a + b, 0) / scores.length)
          : null,
      evaluationsCount: scores.length,
    }))
    .filter((m) => m.evaluationsCount > 0);

  const bestMasteredDomains = [...domainMetrics]
    .filter((m) => (m.averageScorePct ?? 0) >= 65)
    .sort((a, b) => (b.averageScorePct ?? 0) - (a.averageScorePct ?? 0));

  const domainsToReinforce = [...domainMetrics]
    .filter((m) => (m.averageScorePct ?? 100) < 65)
    .sort((a, b) => (a.averageScorePct ?? 0) - (b.averageScorePct ?? 0));

  return {
    scopeType,
    scopeId,
    scopeName,
    enrolledStudentsCount: studentIds.length,
    activeStudentsCount: activeStudents.size,
    generalAveragePct,
    examAveragePct,
    examPassRatePct,
    completedExamsCount: examAttempts.length,
    exercisesCount: exerciseAttempts.length,
    exerciseSuccessRatePct,
    averageProgressionPct,
    bestMasteredDomains,
    domainsToReinforce,
  };
}
