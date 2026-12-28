import type {
  ConversationRecord,
  MessageRecord,
  MessageReportRecord,
  ModerationActionRecord,
  NotificationRecord,
  PedagogicalQuestionRecord,
  MessageAttachment,
} from '../types';
import { apiUrl, formatHttpErrorMessage } from './apiConfig';
import { getAuthToken, setAuthToken, TeacherApiError } from './teacherClient';

async function commRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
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

export const communicationClient = {
  getConversations(): Promise<{ conversations: ConversationRecord[] }> {
    return commRequest('/api/communication/conversations');
  },

  createPrivateConversation(targetUserId: string): Promise<{ conversation: ConversationRecord }> {
    return commRequest('/api/communication/conversations/private', {
      method: 'POST',
      body: JSON.stringify({ targetUserId }),
    });
  },

  getClassDiscussion(classId: string): Promise<{ conversation: ConversationRecord; messages: MessageRecord[] }> {
    return commRequest(`/api/communication/class/${encodeURIComponent(classId)}/discussion`);
  },

  getGroupDiscussion(groupId: string): Promise<{ conversation: ConversationRecord; messages: MessageRecord[] }> {
    return commRequest(`/api/communication/group/${encodeURIComponent(groupId)}/discussion`);
  },

  getMessages(conversationId: string): Promise<{ conversation: ConversationRecord; messages: MessageRecord[] }> {
    return commRequest(`/api/communication/conversations/${encodeURIComponent(conversationId)}/messages`);
  },

  sendMessage(
    conversationId: string,
    content: string,
    attachments?: MessageAttachment[],
  ): Promise<{ message: MessageRecord }> {
    return commRequest(`/api/communication/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content, attachments }),
    });
  },

  archiveConversation(conversationId: string): Promise<{ ok: boolean }> {
    return commRequest(`/api/communication/conversations/${encodeURIComponent(conversationId)}/archive`, {
      method: 'POST',
    });
  },

  reportMessage(messageId: string, reason: string): Promise<{ report: MessageReportRecord }> {
    return commRequest(`/api/communication/messages/${encodeURIComponent(messageId)}/report`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  getPedagogicalQuestions(): Promise<{ questions: PedagogicalQuestionRecord[] }> {
    return commRequest('/api/communication/questions');
  },

  createPedagogicalQuestion(payload: {
    domainId: string;
    domainName: string;
    chapter: string;
    question: string;
    teacherId?: string;
    attachments?: MessageAttachment[];
  }): Promise<{ question: PedagogicalQuestionRecord }> {
    return commRequest('/api/communication/questions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  replyPedagogicalQuestion(
    questionId: string,
    content: string,
    attachments?: MessageAttachment[],
    setResolved = false,
  ): Promise<{ question: PedagogicalQuestionRecord }> {
    return commRequest(`/api/communication/questions/${encodeURIComponent(questionId)}/reply`, {
      method: 'POST',
      body: JSON.stringify({ content, attachments, setResolved }),
    });
  },

  closePedagogicalQuestion(questionId: string): Promise<{ question: PedagogicalQuestionRecord }> {
    return commRequest(`/api/communication/questions/${encodeURIComponent(questionId)}/close`, {
      method: 'POST',
    });
  },

  getNotifications(): Promise<{ notifications: NotificationRecord[] }> {
    return commRequest('/api/communication/notifications');
  },

  markNotificationRead(notificationId: string): Promise<{ ok: boolean }> {
    return commRequest(`/api/communication/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: 'POST',
    });
  },

  markAllNotificationsRead(): Promise<{ ok: boolean }> {
    return commRequest('/api/communication/notifications/read-all', {
      method: 'POST',
    });
  },

  getModerationReports(): Promise<{ reports: MessageReportRecord[]; actions: ModerationActionRecord[] }> {
    return commRequest('/api/admin/communication/reports');
  },

  resolveReport(reportId: string, action: 'resolve' | 'dismiss'): Promise<{ ok: boolean }> {
    return commRequest(`/api/admin/communication/reports/${encodeURIComponent(reportId)}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
  },
};
