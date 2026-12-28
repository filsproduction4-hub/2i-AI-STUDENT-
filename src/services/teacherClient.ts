import type {
  AdminUserProfile,
  AuditLogRecord,
  AuthStatus,
  BrainDiagnosticsStatus,
  BrainSearchTestResult,
  ChatQuotaStatus,
  Conversation,
  DocumentCategory,
  DocumentDashboardStats,
  DocumentFileType,
  DocumentProcessingState,
  DomainChapterNode,
  ImportedDocumentRecord,
  LearningRequestRecord,
  LearningRequestStatus,
  ProposedConcept,
  TeacherDashboardStats,
  TeacherDomain,
  TeacherFormulaRecord,
  TeacherKnowledgeItem,
  TeacherRole,
  TeacherUser,
  TeacherVariableField,
  TechnicalErrorLogRecord,
} from '../types';
import {
  buildClientUserFromFirebase,
  getCurrentFirebaseIdToken,
  mapFirebaseAuthError,
  registerWithEmailPasswordFirebase,
  sendPasswordResetFirebase,
  signInWithEmailPasswordFirebase,
  signOutFirebaseQuietly,
  syncFirebaseProfileToFirestore,
} from '../lib/firebase';
import {
  apiUrl,
  formatHttpErrorMessage,
  isStaticRouteUnavailableError,
} from './apiConfig';
import { notifyAuthChanged } from './authSync';
import { notifyCatalogUpdated } from './domainSync';

/**
 * In-memory Bearer token holder.
 * NEVER stored in localStorage or sessionStorage to reduce XSS token exposure.
 */
let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  const hadToken = memoryToken !== null;
  memoryToken = token;
  if (hadToken && token === null) {
    notifyAuthChanged(null);
  }
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export class TeacherApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'TeacherApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string> | undefined) ?? {}),
  };

  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  } else if (!headers.Authorization) {
    const fbToken = await getCurrentFirebaseIdToken();
    if (fbToken) {
      headers.Authorization = `Bearer ${fbToken}`;
    }
  }

  const response = await fetch(apiUrl(path), {
    cache: 'no-store',
    ...options,
    headers,
  });

  const contentType = response.headers.get('content-type') || '';
  if (response.ok && !contentType.includes('application/json')) {
    throw new TeacherApiError(
      'Réponse serveur invalide (route API non JSON). Vérifie la configuration Cloudflare Workers.',
      502,
      'NON_JSON_RESPONSE',
    );
  }

  const payload = (await response.json().catch(() => ({}))) as {
    message?: string;
    code?: string;
  };

  if (!response.ok) {
    if (response.status === 401 && memoryToken && path !== '/api/auth/login') {
      memoryToken = null;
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

export const teacherClient = {
  getAuthStatus(): Promise<AuthStatus> {
    return request<AuthStatus>('/api/auth/status');
  },

  async bootstrapAdmin(email: string, fullName: string, password: string) {
    const res = await request<{ user: TeacherUser; token: string }>(
      '/api/auth/bootstrap-admin',
      {
        method: 'POST',
        body: JSON.stringify({ email, fullName, password }),
      },
    );
    setAuthToken(res.token);
    notifyAuthChanged(res.user);
    return res.user;
  },

  async login(email: string, password: string): Promise<TeacherUser> {
    const cleanEmail = email.trim();
    try {
      const res = await request<{ user: TeacherUser; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      setAuthToken(res.token);
      notifyAuthChanged(res.user);
      return res.user;
    } catch (err) {
      if (err instanceof TeacherApiError && isStaticRouteUnavailableError(err.status)) {
        try {
          const fb = await signInWithEmailPasswordFirebase(cleanEmail, password);
          const fallbackUser = buildClientUserFromFirebase({
            uid: fb.uid,
            email: fb.email,
            displayName: fb.displayName,
            emailVerified: fb.emailVerified,
            providerData: [{ providerId: 'password' }],
          });
          const user = await this.loginWithFirebaseToken(
            fb.idToken,
            fb.displayName,
            fallbackUser,
          );
          void syncFirebaseProfileToFirestore().catch(() => {});
          return user;
        } catch (fbErr) {
          if (fbErr instanceof TeacherApiError) throw fbErr;
          throw new TeacherApiError(mapFirebaseAuthError(fbErr), 401, 'FIREBASE_AUTH_ERROR');
        }
      }
      throw err;
    }
  },

  async registerStudent(email: string, fullName: string, password: string): Promise<TeacherUser> {
    const cleanEmail = email.trim();
    const cleanName = fullName.trim();
    try {
      const res = await request<{ user: TeacherUser; token: string }>(
        '/api/auth/register-student',
        {
          method: 'POST',
          body: JSON.stringify({ email: cleanEmail, fullName: cleanName, password }),
        },
      );
      setAuthToken(res.token);
      notifyAuthChanged(res.user);
      return res.user;
    } catch (err) {
      if (err instanceof TeacherApiError && isStaticRouteUnavailableError(err.status)) {
        try {
          const fb = await registerWithEmailPasswordFirebase(cleanEmail, password, cleanName);
          const fallbackUser = buildClientUserFromFirebase({
            uid: fb.uid,
            email: fb.email,
            displayName: fb.displayName,
            emailVerified: fb.emailVerified,
            providerData: [{ providerId: 'password' }],
          });
          const user = await this.loginWithFirebaseToken(
            fb.idToken,
            fb.displayName,
            fallbackUser,
          );
          void syncFirebaseProfileToFirestore().catch(() => {});
          return user;
        } catch (fbErr) {
          if (fbErr instanceof TeacherApiError) throw fbErr;
          throw new TeacherApiError(mapFirebaseAuthError(fbErr), 400, 'FIREBASE_REGISTER_ERROR');
        }
      }
      throw err;
    }
  },

  async requestPasswordReset(email: string): Promise<{ ok: boolean; message: string }> {
    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new TeacherApiError('Saisis une adresse e-mail valide.', 400, 'INVALID_EMAIL');
    }
    const safeConfirmation =
      'Si un compte existe pour cette adresse e-mail, un lien de réinitialisation vient d’être envoyé.';
    let firebaseSent = false;
    try {
      await sendPasswordResetFirebase(cleanEmail);
      firebaseSent = true;
    } catch (fbErr) {
      const code =
        fbErr && typeof fbErr === 'object' && 'code' in fbErr
          ? String((fbErr as { code?: unknown }).code)
          : '';
      if (code === 'auth/user-not-found') {
        firebaseSent = true;
      } else if (code === 'auth/operation-not-allowed') {
        throw new TeacherApiError(mapFirebaseAuthError(fbErr), 501, 'EMAIL_PROVIDER_DISABLED');
      } else if (code === 'auth/too-many-requests' || code === 'auth/network-request-failed' || code === 'auth/unauthorized-domain') {
        throw new TeacherApiError(mapFirebaseAuthError(fbErr), 400, code);
      }
    }

    try {
      const res = await request<{ ok: boolean; message?: string }>('/api/auth/password-reset', {
        method: 'POST',
        body: JSON.stringify({ email: cleanEmail }),
      });
      return {
        ok: true,
        message: firebaseSent ? safeConfirmation : res.message || safeConfirmation,
      };
    } catch (err) {
      if (firebaseSent) {
        return { ok: true, message: safeConfirmation };
      }
      if (err instanceof TeacherApiError && isStaticRouteUnavailableError(err.status)) {
        return { ok: true, message: safeConfirmation };
      }
      throw err;
    }
  },

  async loginWithFirebaseToken(
    idToken: string,
    displayName?: string,
    fallbackUser?: TeacherUser,
  ): Promise<TeacherUser> {
    try {
      const res = await request<{ user: TeacherUser; token: string; isNewUser: boolean }>(
        '/api/auth/firebase-login',
        {
          method: 'POST',
          body: JSON.stringify({ idToken, displayName }),
        },
      );
      setAuthToken(res.token);
      notifyAuthChanged(res.user);
      return res.user;
    } catch (err) {
      if (
        fallbackUser &&
        err instanceof TeacherApiError &&
        isStaticRouteUnavailableError(err.status)
      ) {
        memoryToken = null;
        notifyAuthChanged(fallbackUser);
        return fallbackUser;
      }
      throw err;
    }
  },

  async logout() {
    const hadToken = memoryToken !== null;
    await signOutFirebaseQuietly();
    try {
      if (hadToken) {
        await request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
      }
    } catch {
      // Always clear local session even if backend endpoint is unreachable
    } finally {
      memoryToken = null;
      notifyAuthChanged(null);
    }
  },

  getMe() {
    return request<{ user: TeacherUser }>('/api/auth/me');
  },

  async getChatQuota(): Promise<ChatQuotaStatus> {
    const data = await request<Partial<ChatQuotaStatus>>('/api/chat/quota');
    const authenticated = Boolean(data.authenticated);
    const unlimited = Boolean(data.unlimited);
    const limit = typeof data.limit === 'number' ? data.limit : null;
    const used = typeof data.used === 'number' ? data.used : 0;
    const remaining =
      typeof data.remaining === 'number'
        ? data.remaining
        : !authenticated && limit !== null
          ? Math.max(0, limit - used)
          : null;
    if (!authenticated && (limit === null || remaining === null)) {
      throw new TeacherApiError(
        'Format de quota invalide renvoyé par le serveur.',
        502,
        'INVALID_QUOTA_PAYLOAD',
      );
    }
    return {
      authenticated,
      unlimited,
      limit,
      used,
      remaining,
      resetDate: typeof data.resetDate === 'string' ? data.resetDate : '',
      blocked: Boolean(data.blocked),
    };
  },

  getUserConversations() {
    return request<{ conversations: Conversation[] }>('/api/student/conversations');
  },

  saveUserConversations(conversations: Conversation[]) {
    const sanitized = conversations.slice(0, 60).map((conv) => ({
      ...conv,
      messages: conv.messages.slice(-150).map((msg) => ({
        ...msg,
        attachments: msg.attachments?.map(({ previewUrl: _preview, ...rest }) => rest),
      })),
    }));
    return request<{ conversations: Conversation[] }>('/api/student/conversations', {
      method: 'PUT',
      body: JSON.stringify({ conversations: sanitized }),
    });
  },

  deleteUserConversation(convId: string) {
    return request<{ ok: boolean }>(
      `/api/student/conversations/${encodeURIComponent(convId)}`,
      { method: 'DELETE' },
    );
  },

  getDashboard() {
    return request<TeacherDashboardStats>('/api/teacher/dashboard');
  },

  getDomains(includeInactive = false) {
    const qs = includeInactive ? '?includeInactive=true' : '';
    return request<{ domains: TeacherDomain[] }>(`/api/teacher/domains${qs}`);
  },

  getKnowledgeItems() {
    return request<{ items: TeacherKnowledgeItem[] }>('/api/teacher/knowledge');
  },

  async createKnowledge(payload: Record<string, unknown>) {
    const res = await request<{ item: TeacherKnowledgeItem }>('/api/teacher/knowledge', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyCatalogUpdated();
    return res;
  },

  async updateKnowledge(id: string, payload: Record<string, unknown>) {
    const res = await request<{ item: TeacherKnowledgeItem; createdNewVersion: boolean }>(
      `/api/teacher/knowledge/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
    notifyCatalogUpdated();
    return res;
  },

  async submitKnowledge(id: string) {
    const res = await request<{ item: TeacherKnowledgeItem }>(
      `/api/teacher/knowledge/${encodeURIComponent(id)}/submit`,
      { method: 'POST' },
    );
    notifyCatalogUpdated();
    return res;
  },

  async reviewKnowledge(
    id: string,
    action: 'start_review' | 'approve' | 'publish' | 'validate' | 'reject' | 'archive',
    rejectionReason?: string,
  ) {
    const res = await request<{ item: TeacherKnowledgeItem }>(
      `/api/teacher/knowledge/${encodeURIComponent(id)}/review`,
      {
        method: 'POST',
        body: JSON.stringify({ action, rejectionReason }),
      },
    );
    notifyCatalogUpdated();
    return res;
  },

  getFormulas() {
    return request<{ formulas: TeacherFormulaRecord[] }>('/api/teacher/formulas');
  },

  async createFormula(payload: {
    name: string;
    domainId: string;
    definition: string;
    latex: string;
    variables: TeacherVariableField[];
    conditions: string;
    numericExample: string;
    interpretation: string;
  }) {
    const res = await request<{ formula: TeacherFormulaRecord }>('/api/teacher/formulas', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyCatalogUpdated();
    return res;
  },

  async deleteFormula(id: string) {
    const res = await request<{ ok: boolean }>(`/api/teacher/formulas/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    notifyCatalogUpdated();
    return res;
  },

  getDocuments(category?: DocumentCategory) {
    const qs = category ? `?category=${encodeURIComponent(category)}` : '';
    return request<{
      documents: ImportedDocumentRecord[];
      categoryCounts: Record<DocumentCategory, number>;
      dashboard: DocumentDashboardStats;
      maxFileSizeMb: number;
      allowedFormats: DocumentFileType[];
      r2Connected: boolean;
      d1Connected: boolean;
      vectorizeConnected: boolean;
      storageNotice: string;
    }>(`/api/teacher/documents${qs}`);
  },

  getDocumentDashboard() {
    return request<{
      dashboard: DocumentDashboardStats;
      categoryCounts: Record<DocumentCategory, number>;
    }>('/api/teacher/documents/dashboard');
  },

  importDocument(payload: {
    filename: string;
    fileType: DocumentFileType;
    domainId: string;
    chapter: string;
    dataBase64: string;
    forceReprocess?: boolean;
  }) {
    return request<{ document: ImportedDocumentRecord; dashboard?: DocumentDashboardStats }>(
      '/api/teacher/documents/import',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  processNextDocumentBatch(
    docId: string,
    options?: { batchSize?: number; retryErrors?: boolean },
  ) {
    return request<{
      done: boolean;
      pagesProcessed: number;
      pagesRemaining: number;
      pageCount: number;
      errorCount: number;
      processingState?: DocumentProcessingState;
      batchProcessedLabels?: string[];
      batchError?: string;
      document: ImportedDocumentRecord;
      dashboard?: DocumentDashboardStats;
    }>(`/api/teacher/documents/${encodeURIComponent(docId)}/process-next`, {
      method: 'POST',
      body: JSON.stringify(options ?? {}),
    });
  },

  pauseDocumentProcessing(docId: string) {
    return request<{
      document: ImportedDocumentRecord;
      dashboard?: DocumentDashboardStats;
    }>(`/api/teacher/documents/${encodeURIComponent(docId)}/pause`, {
      method: 'POST',
    });
  },

  async downloadDocument(docId: string, fallbackName: string): Promise<void> {
    const headers: Record<string, string> = {};
    if (memoryToken) headers.Authorization = `Bearer ${memoryToken}`;
    const res = await fetch(
      apiUrl(`/api/teacher/documents/${encodeURIComponent(docId)}/download`),
      { headers },
    );
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { message?: string };
      throw new TeacherApiError(
        formatHttpErrorMessage(res.status, err.message),
        res.status,
      );
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fallbackName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  archiveDocument(docId: string, archive = true) {
    return request<{ document: ImportedDocumentRecord }>(
      `/api/teacher/documents/${encodeURIComponent(docId)}/archive`,
      {
        method: 'POST',
        body: JSON.stringify({ archive }),
      },
    );
  },

  reprocessDocument(docId: string) {
    return request<{ document: ImportedDocumentRecord; dashboard?: DocumentDashboardStats }>(
      `/api/teacher/documents/${encodeURIComponent(docId)}/reprocess`,
      { method: 'POST' },
    );
  },

  addDocumentConcept(docId: string, concept: Partial<ProposedConcept> & { title: string }) {
    return request<{ document: ImportedDocumentRecord; concept: ProposedConcept }>(
      `/api/teacher/documents/${encodeURIComponent(docId)}/concepts`,
      {
        method: 'POST',
        body: JSON.stringify(concept),
      },
    );
  },

  updateDocumentConcept(docId: string, conceptId: string, patch: Partial<ProposedConcept>) {
    return request<{ document: ImportedDocumentRecord; concept: ProposedConcept }>(
      `/api/teacher/documents/${encodeURIComponent(docId)}/concepts/${encodeURIComponent(conceptId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(patch),
      },
    );
  },

  deleteDocumentConcept(docId: string, conceptId: string) {
    return request<{ document: ImportedDocumentRecord }>(
      `/api/teacher/documents/${encodeURIComponent(docId)}/concepts/${encodeURIComponent(conceptId)}`,
      { method: 'DELETE' },
    );
  },

  mergeDocumentConcepts(docId: string, conceptIds: string[], mergedTitle?: string) {
    return request<{ document: ImportedDocumentRecord; merged: ProposedConcept }>(
      `/api/teacher/documents/${encodeURIComponent(docId)}/concepts/merge`,
      {
        method: 'POST',
        body: JSON.stringify({ conceptIds, mergedTitle }),
      },
    );
  },

  splitDocumentConcept(docId: string, conceptId: string) {
    return request<{ document: ImportedDocumentRecord; parts: ProposedConcept[] }>(
      `/api/teacher/documents/${encodeURIComponent(docId)}/concepts/${encodeURIComponent(conceptId)}/split`,
      { method: 'POST' },
    );
  },

  async convertDocumentConcept(docId: string, conceptId: string, submitImmediately = false) {
    const res = await request<{ document: ImportedDocumentRecord; item: TeacherKnowledgeItem }>(
      `/api/teacher/documents/${encodeURIComponent(docId)}/concepts/${encodeURIComponent(conceptId)}/convert`,
      {
        method: 'POST',
        body: JSON.stringify({ submitImmediately }),
      },
    );
    notifyCatalogUpdated();
    return res;
  },

  async submitDocumentConcept(docId: string, conceptId: string) {
    const res = await request<{
      document: ImportedDocumentRecord;
      concept: ProposedConcept;
      item: TeacherKnowledgeItem;
      dashboard?: DocumentDashboardStats;
    }>(
      `/api/teacher/documents/${encodeURIComponent(docId)}/concepts/${encodeURIComponent(conceptId)}/submit`,
      { method: 'POST' },
    );
    notifyCatalogUpdated();
    return res;
  },

  async reviewDocumentConcept(
    docId: string,
    conceptId: string,
    action: 'publish' | 'reject' | 'archive',
    rejectionReason?: string,
  ) {
    const res = await request<{
      document: ImportedDocumentRecord;
      concept: ProposedConcept;
      item?: TeacherKnowledgeItem;
      dashboard?: DocumentDashboardStats;
    }>(
      `/api/teacher/documents/${encodeURIComponent(docId)}/concepts/${encodeURIComponent(conceptId)}/review`,
      {
        method: 'POST',
        body: JSON.stringify({ action, rejectionReason }),
      },
    );
    notifyCatalogUpdated();
    return res;
  },

  async batchValidateDocumentConcepts(
    docId: string,
    conceptIds: string[],
    mode: 'draft' | 'submit' | 'publish' | 'reject',
    rejectionReason?: string,
  ) {
    const res = await request<{
      document: ImportedDocumentRecord;
      items: TeacherKnowledgeItem[];
      errors: Array<{ conceptId: string; message: string }>;
      dashboard?: DocumentDashboardStats;
    }>(`/api/teacher/documents/${encodeURIComponent(docId)}/batch-validate`, {
      method: 'POST',
      body: JSON.stringify({ conceptIds, mode, rejectionReason }),
    });
    notifyCatalogUpdated();
    return res;
  },

  getLearningRequests() {
    return request<{ requests: LearningRequestRecord[] }>('/api/teacher/learning-requests');
  },

  updateLearningRequestStatus(id: string, status: LearningRequestStatus) {
    return request<{ request: LearningRequestRecord }>(
      `/api/teacher/learning-requests/${encodeURIComponent(id)}/status`,
      {
        method: 'POST',
        body: JSON.stringify({ status }),
      },
    );
  },

  // --- Admin ---
  getTeachers() {
    return request<{ teachers: TeacherUser[] }>('/api/admin/teachers');
  },

  createTeacher(payload: {
    email: string;
    fullName: string;
    password: string;
    domainIds: string[];
    bio?: string;
  }) {
    return request<{ teacher: TeacherUser }>('/api/admin/teachers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateTeacher(
    id: string,
    payload: {
      fullName?: string;
      domainIds?: string[];
      active?: boolean;
      bio?: string;
    },
  ) {
    return request<{ teacher: TeacherUser }>(
      `/api/admin/teachers/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
  },

  getTeacherContributions(id: string) {
    return request<{
      knowledge: TeacherKnowledgeItem[];
      formulas: TeacherFormulaRecord[];
      documents: ImportedDocumentRecord[];
      history: AuditLogRecord[];
    }>(`/api/admin/teachers/${encodeURIComponent(id)}/contributions`);
  },

  getAdminUsers(q = '', role: TeacherRole | 'all' = 'all') {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (role !== 'all') params.set('role', role);
    const qs = params.toString();
    return request<{ users: TeacherUser[] }>(`/api/admin/users${qs ? `?${qs}` : ''}`);
  },

  getAdminUserProfile(id: string) {
    return request<AdminUserProfile>(`/api/admin/users/${encodeURIComponent(id)}/profile`);
  },

  changeUserRole(id: string, role: 'enseignant' | 'etudiant', domainIds?: string[]) {
    return request<{ user: TeacherUser }>(`/api/admin/users/${encodeURIComponent(id)}/role`, {
      method: 'POST',
      body: JSON.stringify({ role, domainIds }),
    });
  },

  async addDomain(payload: { name: string; code: string; description: string }) {
    const res = await request<{ domain: TeacherDomain }>('/api/admin/domains', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notifyCatalogUpdated();
    return res;
  },

  async updateDomain(
    domainId: string,
    payload: { name?: string; code?: string; description?: string; active?: boolean },
  ) {
    const res = await request<{ domain: TeacherDomain }>(
      `/api/admin/domains/${encodeURIComponent(domainId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
    notifyCatalogUpdated();
    return res;
  },

  async deleteDomain(domainId: string, force = false) {
    const qs = force ? '?force=true' : '';
    const res = await request<{ ok: boolean }>(
      `/api/admin/domains/${encodeURIComponent(domainId)}${qs}`,
      { method: 'DELETE' },
    );
    notifyCatalogUpdated();
    return res;
  },

  async addSubdomain(domainId: string, payload: { name: string; description: string }) {
    const res = await request<{ subdomain: { id: string; domainId: string; name: string } }>(
      `/api/admin/domains/${encodeURIComponent(domainId)}/subdomains`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    notifyCatalogUpdated();
    return res;
  },

  async addChapter(domainId: string, name: string) {
    const res = await request<{ chapter: DomainChapterNode }>(
      `/api/admin/domains/${encodeURIComponent(domainId)}/chapters`,
      {
        method: 'POST',
        body: JSON.stringify({ name }),
      },
    );
    notifyCatalogUpdated();
    return res;
  },

  async deleteChapter(domainId: string, chapterId: string) {
    const res = await request<{ ok: boolean }>(
      `/api/admin/domains/${encodeURIComponent(domainId)}/chapters/${encodeURIComponent(chapterId)}`,
      { method: 'DELETE' },
    );
    notifyCatalogUpdated();
    return res;
  },

  getAuditLogs(limit = 150) {
    return request<{ logs: AuditLogRecord[] }>(`/api/admin/audit-logs?limit=${limit}`);
  },

  getErrorLogs(limit = 100) {
    return request<{ logs: TechnicalErrorLogRecord[] }>(`/api/admin/error-logs?limit=${limit}`);
  },

  getBrainStatus() {
    return request<BrainDiagnosticsStatus>('/api/admin/brain/status');
  },

  reindexBrain(itemId?: string) {
    return request<{
      ok: boolean;
      indexedCount?: number;
      errorCount?: number;
    }>('/api/admin/brain/reindex', {
      method: 'POST',
      body: JSON.stringify({ itemId }),
    });
  },

  testBrainSearch(query: string) {
    return request<BrainSearchTestResult>('/api/admin/brain/test-search', {
      method: 'POST',
      body: JSON.stringify({ query }),
    });
  },
};
