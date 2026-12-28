import type {
  AcademicYearRecord,
  AdminAssignmentSummary,
  AdminClassSummary,
  AdminStudentSummary,
  AnnouncementCategory,
  ClassAnnouncementRecord,
  ClassGroupRecord,
  ClassJoinRequestRecord,
  ClassroomRecord,
  InviteCodeRecord,
  OpenClassSummary,
  PedagogicalOverviewResponse,
  StudentMyClassPayload,
  TeacherClassAssignmentRecord,
  TeacherClassDetailPayload,
  TeacherClassSummary,
  TeacherUser,
} from '../types';
import { apiUrl, formatHttpErrorMessage } from './apiConfig';
import { getAuthToken, setAuthToken, TeacherApiError } from './teacherClient';

async function classRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string> | undefined) ?? {}),
  };

  const token = getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(apiUrl(path), {
    cache: 'no-store',
    ...options,
    headers,
  });

  const payload = (await response.json().catch(() => ({}))) as {
    message?: string;
    code?: string;
  };

  if (!response.ok) {
    if (response.status === 401 && token) {
      setAuthToken(null);
    }
    throw new TeacherApiError(
      formatHttpErrorMessage(response.status, payload.message),
      response.status,
      payload.code,
    );
  }

  return payload as T;
}

export const classClient = {
  // Student Endpoints
  getMyClass(): Promise<StudentMyClassPayload> {
    return classRequest('/api/student/my-class');
  },

  discoverClasses(): Promise<{ classes: OpenClassSummary[] }> {
    return classRequest('/api/student/classes/discover');
  },

  joinByCode(
    code: string,
    classId?: string,
  ): Promise<{
    joined: boolean;
    alreadyMember: boolean;
    classId: string;
    className: string;
    groupId?: string;
    groupName?: string;
  }> {
    return classRequest('/api/student/join-by-code', {
      method: 'POST',
      body: JSON.stringify({ code, classId }),
    });
  },

  requestJoinClass(
    classId: string,
    payload?: { groupId?: string; message?: string },
  ): Promise<{ request: ClassJoinRequestRecord }> {
    return classRequest(`/api/student/classes/${encodeURIComponent(classId)}/request-join`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    });
  },

  // Teacher Class Portal Endpoints
  getTeacherClasses(): Promise<{ classes: TeacherClassSummary[] }> {
    return classRequest('/api/teacher/classes');
  },

  getTeacherClassDetail(classId: string): Promise<TeacherClassDetailPayload> {
    return classRequest(`/api/teacher/classes/${encodeURIComponent(classId)}`);
  },

  createInviteCode(
    classId: string,
    payload: { groupId?: string; maxUses?: number | null; expiresAt?: string; customCode?: string },
  ): Promise<{ inviteCode: InviteCodeRecord }> {
    return classRequest(`/api/teacher/classes/${encodeURIComponent(classId)}/invite-codes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  toggleInviteCode(codeId: string, active: boolean): Promise<{ inviteCode: InviteCodeRecord }> {
    return classRequest(`/api/teacher/invite-codes/${encodeURIComponent(codeId)}/deactivate`, {
      method: 'POST',
      body: JSON.stringify({ active }),
    });
  },

  reviewJoinRequest(
    classId: string,
    reqId: string,
    decision: 'approve' | 'reject',
    rejectionReason?: string,
  ): Promise<{ request: ClassJoinRequestRecord }> {
    return classRequest(
      `/api/teacher/classes/${encodeURIComponent(classId)}/join-requests/${encodeURIComponent(reqId)}/review`,
      {
        method: 'POST',
        body: JSON.stringify({ decision, rejectionReason }),
      },
    );
  },

  publishAnnouncement(
    classId: string,
    payload: {
      title: string;
      content: string;
      category: AnnouncementCategory;
      groupIds: string[];
      publishedAt?: string;
      expiresAt?: string;
    },
  ): Promise<{ announcement: ClassAnnouncementRecord }> {
    return classRequest(`/api/teacher/classes/${encodeURIComponent(classId)}/announcements`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteAnnouncement(annId: string): Promise<{ ok: boolean }> {
    return classRequest(`/api/teacher/announcements/${encodeURIComponent(annId)}`, {
      method: 'DELETE',
    });
  },

  addTeacherGroupMember(classId: string, groupId: string, studentId: string): Promise<void> {
    return classRequest(
      `/api/teacher/classes/${encodeURIComponent(classId)}/groups/${encodeURIComponent(groupId)}/members`,
      {
        method: 'POST',
        body: JSON.stringify({ studentId }),
      },
    );
  },

  removeTeacherGroupMember(classId: string, groupId: string, studentId: string): Promise<void> {
    return classRequest(
      `/api/teacher/classes/${encodeURIComponent(classId)}/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(studentId)}`,
      {
        method: 'DELETE',
      },
    );
  },

  async downloadClassExport(classId: string, format: 'csv' | 'json'): Promise<void> {
    const token = getAuthToken();
    const res = await fetch(
      apiUrl(`/api/teacher/classes/${encodeURIComponent(classId)}/export?format=${format}`),
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      },
    );
    if (!res.ok) {
      throw new Error('Impossible d’exporter les résultats de la classe.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `classe-${classId}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Admin School Management Endpoints
  getAcademicYears(): Promise<{ academicYears: AcademicYearRecord[] }> {
    return classRequest('/api/admin/academic-years');
  },

  createAcademicYear(payload: {
    name: string;
    startDate: string;
    endDate: string;
  }): Promise<{ academicYear: AcademicYearRecord }> {
    return classRequest('/api/admin/academic-years', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  closeAcademicYear(
    yearId: string,
    archiveClasses = true,
  ): Promise<{ academicYear: AcademicYearRecord; archivedClassesCount: number }> {
    return classRequest(`/api/admin/academic-years/${encodeURIComponent(yearId)}/close`, {
      method: 'POST',
      body: JSON.stringify({ archiveClasses }),
    });
  },

  getAdminClasses(): Promise<{ classes: AdminClassSummary[] }> {
    return classRequest('/api/admin/classes');
  },

  createClass(payload: {
    name: string;
    description: string;
    studyLevel: string;
    academicYearId?: string;
    domainIds: string[];
    allowJoinRequests?: boolean;
  }): Promise<{ classroom: ClassroomRecord }> {
    return classRequest('/api/admin/classes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateClass(
    classId: string,
    patch: Partial<{
      name: string;
      description: string;
      studyLevel: string;
      academicYearId: string;
      domainIds: string[];
      allowJoinRequests: boolean;
      status: 'active' | 'archived';
    }>,
  ): Promise<{ classroom: ClassroomRecord }> {
    return classRequest(`/api/admin/classes/${encodeURIComponent(classId)}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  archiveClass(classId: string, archive = true): Promise<{ classroom: ClassroomRecord }> {
    return classRequest(`/api/admin/classes/${encodeURIComponent(classId)}/archive`, {
      method: 'POST',
      body: JSON.stringify({ archive }),
    });
  },

  createGroup(
    classId: string,
    payload: { name: string; description: string },
  ): Promise<{ group: ClassGroupRecord }> {
    return classRequest(`/api/admin/classes/${encodeURIComponent(classId)}/groups`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateGroup(
    groupId: string,
    patch: Partial<{ name: string; description: string; status: 'active' | 'archived' }>,
  ): Promise<{ group: ClassGroupRecord }> {
    return classRequest(`/api/admin/groups/${encodeURIComponent(groupId)}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  getAdminStudents(): Promise<{ students: AdminStudentSummary[] }> {
    return classRequest('/api/admin/students');
  },

  enrollStudent(
    classId: string,
    payload: {
      studentId?: string;
      email?: string;
      fullName?: string;
      password?: string;
      groupIds?: string[];
    },
  ): Promise<{ student: TeacherUser; alreadyEnrolled: boolean }> {
    return classRequest(`/api/admin/classes/${encodeURIComponent(classId)}/enroll`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  removeStudentFromClass(classId: string, studentId: string): Promise<{ ok: boolean }> {
    return classRequest(
      `/api/admin/classes/${encodeURIComponent(classId)}/students/${encodeURIComponent(studentId)}`,
      { method: 'DELETE' },
    );
  },

  addAdminGroupMember(groupId: string, studentId: string): Promise<void> {
    return classRequest(`/api/admin/groups/${encodeURIComponent(groupId)}/members`, {
      method: 'POST',
      body: JSON.stringify({ studentId }),
    });
  },

  removeAdminGroupMember(groupId: string, studentId: string): Promise<void> {
    return classRequest(
      `/api/admin/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(studentId)}`,
      { method: 'DELETE' },
    );
  },

  getAssignments(): Promise<{ assignments: AdminAssignmentSummary[] }> {
    return classRequest('/api/admin/assignments');
  },

  createAssignment(payload: {
    teacherId: string;
    classId: string;
    allGroups: boolean;
    groupIds: string[];
    domainIds: string[];
  }): Promise<{ assignment: TeacherClassAssignmentRecord }> {
    return classRequest('/api/admin/assignments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateAssignment(
    assignmentId: string,
    patch: Partial<{
      allGroups: boolean;
      groupIds: string[];
      domainIds: string[];
      status: 'active' | 'suspended';
      suspendedReason: string;
    }>,
  ): Promise<{ assignment: TeacherClassAssignmentRecord }> {
    return classRequest(`/api/admin/assignments/${encodeURIComponent(assignmentId)}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  deleteAssignment(assignmentId: string): Promise<{ ok: boolean }> {
    return classRequest(`/api/admin/assignments/${encodeURIComponent(assignmentId)}`, {
      method: 'DELETE',
    });
  },

  getPedagogicalOverview(): Promise<PedagogicalOverviewResponse> {
    return classRequest('/api/admin/pedagogical-overview');
  },
};
