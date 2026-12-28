import type {
  StudentNoteRecord,
  StudentSheetRecord,
  StudentPersonalDocumentRecord,
  StudentFolderRecord,
  StudentFavoriteRecord,
  StudentCalendarEventRecord,
  StudentTaskRecord,
} from '../types';
import { apiUrl, formatHttpErrorMessage } from './apiConfig';
import { getAuthToken, setAuthToken, TeacherApiError } from './teacherClient';

async function personalRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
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

export interface StudentWorkspacePayload {
  notes: StudentNoteRecord[];
  sheets: StudentSheetRecord[];
  docs: StudentPersonalDocumentRecord[];
  folders: StudentFolderRecord[];
  favorites: StudentFavoriteRecord[];
  calendarEvents: StudentCalendarEventRecord[];
  tasks: StudentTaskRecord[];
  officialExams: StudentCalendarEventRecord[];
}

export const personalClient = {
  getWorkspace(): Promise<StudentWorkspacePayload> {
    return personalRequest<StudentWorkspacePayload>('/api/student/workspace');
  },

  saveNote(payload: { id?: string; title: string; content: string; domainId: string; domainName: string; chapter: string }): Promise<{ note: StudentNoteRecord }> {
    return personalRequest('/api/student/notes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteNote(id: string): Promise<{ ok: boolean }> {
    return personalRequest(`/api/student/notes/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  saveSheet(payload: {
    id?: string;
    title: string;
    definition: string;
    explanations: string;
    formulas: string;
    examples: string;
    domainId: string;
    domainName: string;
    chapter: string;
    sourceKnowledgeId?: string;
    sourceReference?: string;
  }): Promise<{ sheet: StudentSheetRecord }> {
    return personalRequest('/api/student/sheets', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteSheet(id: string): Promise<{ ok: boolean }> {
    return personalRequest(`/api/student/sheets/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  uploadDoc(payload: { name: string; fileType: string; dataBase64: string; mimeType: string; folderId?: string; sizeBytes?: number }): Promise<{ doc: StudentPersonalDocumentRecord }> {
    return personalRequest('/api/student/docs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteDoc(id: string): Promise<{ ok: boolean }> {
    return personalRequest(`/api/student/docs/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  createFolder(payload: { name: string; type: 'document' | 'note' | 'sheet' }): Promise<{ folder: StudentFolderRecord }> {
    return personalRequest('/api/student/folders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteFolder(id: string): Promise<{ ok: boolean }> {
    return personalRequest(`/api/student/folders/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  addFavorite(payload: { targetType: 'course' | 'chapter' | 'notion' | 'exercise' | 'sheet'; targetId: string; title: string; domainId: string; domainName: string }): Promise<{ favorite: StudentFavoriteRecord }> {
    return personalRequest('/api/student/favorites', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteFavorite(id: string): Promise<{ ok: boolean }> {
    return personalRequest(`/api/student/favorites/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  saveCalendarEvent(payload: { id?: string; title: string; description?: string; eventType: 'revision' | 'homework' | 'exam' | 'study' | 'deadline'; startAt: string; reminder?: boolean }): Promise<{ event: StudentCalendarEventRecord }> {
    return personalRequest('/api/student/calendar', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteCalendarEvent(id: string): Promise<{ ok: boolean }> {
    return personalRequest(`/api/student/calendar/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  saveTask(payload: { id?: string; title: string; dueDate?: string; priority: 'basse' | 'moyenne' | 'haute'; domainId?: string; domainName?: string; completed?: boolean }): Promise<{ task: StudentTaskRecord }> {
    return personalRequest('/api/student/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteTask(id: string): Promise<{ ok: boolean }> {
    return personalRequest(`/api/student/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};
