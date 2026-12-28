import type {
  ExamAnswerRecord,
  ExamAttemptRecord,
  ExamLeaderboardEntry,
  ExamMode,
  ExamQuestion,
  ExamQuestionType,
  SanitizedExamAttemptResponse,
  StudentExamHistoryEntry,
  StudentExamResultsResponse,
  StudentExamSummary,
  TeacherExamRecord,
  TeacherExamSubmissionStats,
} from '../types';
import { apiUrl, formatHttpErrorMessage } from './apiConfig';
import { getAuthToken, setAuthToken, TeacherApiError } from './teacherClient';

async function examRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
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
    if (response.status === 401 && token && path !== '/api/auth/login') {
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

export const examClient = {
  // Student & Shared Exam Endpoints
  getAvailableExams(params?: { mode?: ExamMode; domainId?: string }): Promise<{
    exams: StudentExamSummary[];
    serverNow: string;
  }> {
    const qs = new URLSearchParams();
    if (params?.mode) qs.set('mode', params.mode);
    if (params?.domainId && params.domainId !== 'all') qs.set('domainId', params.domainId);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return examRequest(`/api/exams/available${suffix}`);
  },

  createPersonalExam(params: {
    domainId: string;
    chapters: string[];
    questionCount: number;
    questionTypes: ExamQuestionType[];
    durationMinutes: number | null;
    title?: string;
  }): Promise<{ exam: StudentExamSummary }> {
    return examRequest('/api/exams/personal/create', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  startExam(examId: string, accessCode?: string): Promise<SanitizedExamAttemptResponse> {
    return examRequest(`/api/exams/${encodeURIComponent(examId)}/start`, {
      method: 'POST',
      body: JSON.stringify({ accessCode }),
    });
  },

  getAttempt(attemptId: string): Promise<SanitizedExamAttemptResponse> {
    return examRequest(`/api/exams/attempts/${encodeURIComponent(attemptId)}`);
  },

  autoSaveAnswers(
    attemptId: string,
    answers: Record<
      string,
      Pick<ExamAnswerRecord, 'selectedOptionIndex' | 'selectedOptionIndices' | 'textAnswer'>
    >,
  ): Promise<{
    ok: boolean;
    savedAt: string;
    serverNow: string;
    remainingSeconds: number | null;
  }> {
    return examRequest(`/api/exams/attempts/${encodeURIComponent(attemptId)}/answers`, {
      method: 'PUT',
      body: JSON.stringify({ answers }),
    });
  },

  submitAttempt(
    attemptId: string,
    payload?: {
      answers?: Record<
        string,
        Pick<ExamAnswerRecord, 'selectedOptionIndex' | 'selectedOptionIndices' | 'textAnswer'>
      >;
      autoSubmitted?: boolean;
    },
  ): Promise<SanitizedExamAttemptResponse> {
    return examRequest(`/api/exams/attempts/${encodeURIComponent(attemptId)}/submit`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    });
  },

  getStudentResults(): Promise<StudentExamResultsResponse> {
    return examRequest('/api/exams/results');
  },

  getStudentHistory(): Promise<{ history: StudentExamHistoryEntry[] }> {
    return examRequest('/api/exams/history');
  },

  getLeaderboard(examId: string): Promise<{
    examId: string;
    examTitle: string;
    leaderboard: ExamLeaderboardEntry[];
  }> {
    return examRequest(`/api/exams/${encodeURIComponent(examId)}/leaderboard`);
  },

  // Teacher & Admin Exam Management Endpoints
  listTeacherExams(): Promise<{
    exams: TeacherExamRecord[];
    bankQuestions: ExamQuestion[];
  }> {
    return examRequest('/api/teacher/exams');
  },

  createTeacherExam(payload: {
    mode: ExamMode;
    title: string;
    description: string;
    instructions: string;
    domainId: string;
    chapters: string[];
    durationMinutes: number | null;
    startAt?: string;
    endAt?: string;
    maxAttempts: number;
    passingScorePct: number;
    accessCode?: string;
    hideExpectedAnswersUntilClose: boolean;
    leaderboardEnabled: boolean;
    visibilityScope?: 'public' | 'class' | 'group' | 'selected_students';
    classId?: string;
    groupId?: string;
    allowedStudentIds?: string[];
    questions: Partial<ExamQuestion>[];
    status?: 'draft' | 'scheduled' | 'published';
  }): Promise<{ exam: TeacherExamRecord }> {
    return examRequest('/api/teacher/exams', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateTeacherExam(
    examId: string,
    patch: Record<string, unknown>,
  ): Promise<{ exam: TeacherExamRecord }> {
    return examRequest(`/api/teacher/exams/${encodeURIComponent(examId)}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  generateTeacherExamQuestions(
    examId: string,
    params: {
      count: number;
      questionTypes: ExamQuestionType[];
      chapters?: string[];
      append?: boolean;
    },
  ): Promise<{ generatedQuestions: ExamQuestion[]; totalPoints: number }> {
    return examRequest(`/api/teacher/exams/${encodeURIComponent(examId)}/generate-questions`, {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  publishTeacherExam(examId: string): Promise<{ exam: TeacherExamRecord }> {
    return examRequest(`/api/teacher/exams/${encodeURIComponent(examId)}/publish`, {
      method: 'POST',
    });
  },

  closeTeacherExam(examId: string): Promise<{ exam: TeacherExamRecord }> {
    return examRequest(`/api/teacher/exams/${encodeURIComponent(examId)}/close`, {
      method: 'POST',
    });
  },

  createBankQuestion(payload: Partial<ExamQuestion> & { submitForValidation?: boolean }): Promise<{
    question: ExamQuestion;
  }> {
    return examRequest('/api/teacher/exam-questions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  validateBankQuestion(
    questionId: string,
    action: 'publish' | 'reject',
    rejectionReason?: string,
  ): Promise<{ question: ExamQuestion }> {
    return examRequest(`/api/teacher/exam-questions/${encodeURIComponent(questionId)}/validate`, {
      method: 'POST',
      body: JSON.stringify({ action, rejectionReason }),
    });
  },

  getTeacherExamSubmissions(examId: string): Promise<{
    exam: TeacherExamRecord;
    attempts: ExamAttemptRecord[];
    stats: TeacherExamSubmissionStats;
  }> {
    return examRequest(`/api/teacher/exams/${encodeURIComponent(examId)}/submissions`);
  },

  gradeAttemptManually(
    attemptId: string,
    grades: Array<{
      questionId: string;
      pointsEarned: number;
      verdict?: 'correct' | 'partial' | 'incorrect';
      feedback?: string;
    }>,
  ): Promise<{ attempt: ExamAttemptRecord }> {
    return examRequest(`/api/teacher/exams/attempts/${encodeURIComponent(attemptId)}/grade`, {
      method: 'POST',
      body: JSON.stringify({ grades }),
    });
  },

  async downloadExport(examId: string, format: 'csv' | 'json'): Promise<void> {
    const token = getAuthToken();
    const res = await fetch(
      apiUrl(`/api/teacher/exams/${encodeURIComponent(examId)}/export?format=${format}`),
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      },
    );
    if (!res.ok) {
      throw new Error('Impossible d’exporter les résultats.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `resultats-${examId}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
