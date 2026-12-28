import type {
  CollectiveReportData,
  PersonalProgressStep,
  StudentAcademicIntelligence,
} from '../types';
import { apiUrl, formatHttpErrorMessage } from './apiConfig';
import { getAuthToken, setAuthToken, TeacherApiError } from './teacherClient';

async function intelligenceRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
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

export const intelligenceClient = {
  // Student
  getAcademicIntelligence(): Promise<StudentAcademicIntelligence> {
    return intelligenceRequest<StudentAcademicIntelligence>('/api/student/academic-intelligence');
  },

  updateProgressPlan(steps: PersonalProgressStep[]): Promise<{ ok: boolean; steps: PersonalProgressStep[] }> {
    return intelligenceRequest('/api/student/academic-intelligence/plan', {
      method: 'POST',
      body: JSON.stringify({ steps }),
    });
  },

  // Teacher / Admin
  getStudentAcademicReport(studentId: string): Promise<StudentAcademicIntelligence> {
    return intelligenceRequest<StudentAcademicIntelligence>(
      `/api/teacher/student/${encodeURIComponent(studentId)}/academic-report`,
    );
  },

  getClassCollectiveReport(classId: string): Promise<CollectiveReportData> {
    return intelligenceRequest<CollectiveReportData>(
      `/api/teacher/class/${encodeURIComponent(classId)}/collective-report`,
    );
  },

  async downloadClassCollectiveReportCsv(classId: string, className = 'classe'): Promise<void> {
    const token = getAuthToken();
    const res = await fetch(
      apiUrl(`/api/teacher/class/${encodeURIComponent(classId)}/collective-report?format=csv`),
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      },
    );
    if (!res.ok) {
      throw new Error('Impossible de télécharger le rapport collectif.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rapport-pedagogique-${className.replace(/\s+/g, '_')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
