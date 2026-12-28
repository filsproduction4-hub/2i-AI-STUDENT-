import type {
  LearningCatalogResponse,
  LearningDashboardStats,
  LearningDifficulty,
  LearningExerciseType,
  LearningQuestion,
  LearningSourceDetail,
  StudentExerciseAttempt,
  StudentHistoryData,
  StudentQuizSessionState,
  StudentRevisionRecord,
  TeacherUser,
} from '../types';
import { apiUrl, formatHttpErrorMessage } from './apiConfig';
import { notifyAuthChanged } from './authSync';
import { getAuthToken, setAuthToken, TeacherApiError, teacherClient } from './teacherClient';

async function learnRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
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
      notifyAuthChanged(null);
    }
    throw new TeacherApiError(
      formatHttpErrorMessage(response.status, payload.message),
      response.status,
      payload.code,
    );
  }

  return payload as T;
}

export const learningClient = {
  async getMe(): Promise<TeacherUser | null> {
    if (!getAuthToken()) return null;
    try {
      const res = await learnRequest<{ user: TeacherUser }>('/api/auth/me');
      return res.user;
    } catch {
      return null;
    }
  },

  login(email: string, password: string): Promise<TeacherUser> {
    return teacherClient.login(email, password);
  },

  registerStudent(email: string, fullName: string, password: string): Promise<TeacherUser> {
    return teacherClient.registerStudent(email, fullName, password);
  },

  logout(): Promise<void> {
    return teacherClient.logout();
  },

  getCatalog(): Promise<LearningCatalogResponse> {
    return learnRequest<LearningCatalogResponse>('/api/learn/catalog');
  },

  askRevisionQuestion(
    knowledgeId: string,
    question: string,
  ): Promise<{
    answer: string;
    grounded: boolean;
    sources: LearningSourceDetail[];
  }> {
    return learnRequest('/api/learn/revision/ask', {
      method: 'POST',
      body: JSON.stringify({ knowledgeId, question }),
    });
  },

  recordRevision(knowledgeId: string): Promise<{
    revision: StudentRevisionRecord;
    dashboard: LearningDashboardStats;
  }> {
    return learnRequest('/api/learn/revision/record', {
      method: 'POST',
      body: JSON.stringify({ knowledgeId }),
    });
  },

  generateExercise(params: {
    domainId: string;
    chapter?: string;
    knowledgeId?: string;
    exerciseType: LearningExerciseType;
  }): Promise<{ question: LearningQuestion }> {
    return learnRequest('/api/learn/exercises/generate', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  submitExercise(params: {
    questionId: string;
    studentAnswer: string;
    selectedOptionIndex?: number;
  }): Promise<{
    attempt: StudentExerciseAttempt;
    dashboard: LearningDashboardStats;
  }> {
    return learnRequest('/api/learn/exercises/submit', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  startQuiz(params: {
    domainId: string;
    chapter?: string;
    questionCount: number;
    difficulty?: LearningDifficulty;
  }): Promise<{ session: StudentQuizSessionState }> {
    return learnRequest('/api/learn/quiz/start', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  getQuizSession(sessionId: string): Promise<{ session: StudentQuizSessionState }> {
    return learnRequest(`/api/learn/quiz/${encodeURIComponent(sessionId)}`);
  },

  answerQuizQuestion(
    sessionId: string,
    params: {
      studentAnswer: string;
      selectedOptionIndex?: number;
    },
  ): Promise<{
    attempt: StudentExerciseAttempt;
    session: StudentQuizSessionState;
    dashboard: LearningDashboardStats;
  }> {
    return learnRequest(`/api/learn/quiz/${encodeURIComponent(sessionId)}/answer`, {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  getDashboard(): Promise<{ dashboard: LearningDashboardStats }> {
    return learnRequest('/api/learn/dashboard');
  },

  getHistory(): Promise<{ history: StudentHistoryData }> {
    return learnRequest('/api/learn/history');
  },
};
