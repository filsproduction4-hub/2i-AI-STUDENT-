import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INITIAL_DOMAINS } from '../knowledge/domains.ts';
import { FICTIVE_TEST_KNOWLEDGE } from '../knowledge/testDataset.ts';
import { centralSearchIndex, isItemPublished, normalizeText } from '../knowledge/searchIndex.ts';
import type {
  DomainChapterNode,
  DomainNode,
  KnowledgeItem,
  KnowledgeRepository,
  KnowledgeStatus,
  PublicationLifecycleStatus,
  SubdomainNode,
} from '../knowledge/types.ts';
import {
  generateSessionToken,
  getSessionExpiryIso,
  hashPassword,
  hashSessionToken,
  isAuthorizedAdmin,
  isAuthorizedAdminEmail,
  toPublicUser,
  verifyPassword,
} from './auth.ts';
import type {
  AcademicYearRecord,
  AuditLogRecord,
  ClassAnnouncementRecord,
  ClassGroupRecord,
  ClassJoinRequestRecord,
  ClassMembershipRecord,
  ClassroomRecord,
  ConceptWorkflowStatus,
  DocumentCategory,
  DocumentPageUnit,
  DocumentProcessingLog,
  DocumentProcessingState,
  ExamAttempt,
  ExamDefinition,
  ExamQuestion,
  ExtendedKnowledgeItem,
  FormulaRecord,
  GroupMembershipRecord,
  ImportedDocumentRecord,
  InviteCodeRecord,
  LearningRequestRecord,
  LearningRequestStatus,
  ProposedConcept,
  PublicUser,
  StudentExerciseAttempt,
  StudentQuizSession,
  StudentRevisionRecord,
  TeacherClassAssignmentRecord,
  TeacherStoreData,
  TechnicalErrorLogRecord,
  UserRecord,
  WorkflowStage,
  ConversationRecord,
  MessageRecord,
  MessageAttachment,
  PedagogicalQuestionRecord,
  PedagogicalQuestionReply,
  NotificationRecord,
  MessageReportRecord,
  ModerationActionRecord,
  StudentNoteRecord,
  StudentSheetRecord,
  StudentPersonalDocumentRecord,
  StudentFolderRecord,
  StudentFavoriteRecord,
  StudentCalendarEventRecord,
  StudentTaskRecord,
  StoredConversation,
  UserRole,
} from './types.ts';

export const GUEST_DAILY_QUESTION_LIMIT = 20;

export function getUtcDateKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function redactSensitiveText(text: string): string {
  return String(text || '')
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_API_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/(x-goog-api-key|apiKey|api_key|password|mot_de_passe|secret|token)\s*[:=]\s*[^\s,;}"']+/gi, '$1=[REDACTED]')
    .slice(0, 600);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveExistingServerDir(subdir: 'data' | 'knowledge', sentinelFile: string): string {
  const candidates = [
    path.resolve(__dirname, '..', subdir),
    path.resolve(__dirname, 'server', subdir),
    path.resolve(process.cwd(), 'server', subdir),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, sentinelFile)) || fs.existsSync(dir)) {
      return dir;
    }
  }
  return candidates[2];
}

const DATA_DIR = resolveExistingServerDir('data', '2i-store.json');
const STORE_PATH = path.resolve(DATA_DIR, '2i-store.json');
const KNOWLEDGE_DIR = resolveExistingServerDir('knowledge', 'publishedSnapshot.json');
const PUBLISHED_SNAPSHOT_PATH = path.resolve(KNOWLEDGE_DIR, 'publishedSnapshot.json');

function genId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

function mapLifecycleToLegacyStatus(lifecycle: PublicationLifecycleStatus): KnowledgeStatus {
  switch (lifecycle) {
    case 'published':
      return 'valide';
    case 'pending':
    case 'under_review':
    case 'approved':
      return 'en_attente';
    case 'archived':
      return 'archive';
    case 'draft':
    case 'rejected':
    default:
      return 'brouillon';
  }
}

function resolveLifecycleStatus(item: Partial<ExtendedKnowledgeItem>): PublicationLifecycleStatus {
  const validLifecycles = new Set<PublicationLifecycleStatus>([
    'draft',
    'pending',
    'under_review',
    'approved',
    'published',
    'rejected',
    'archived',
  ]);
  if (item.lifecycleStatus && validLifecycles.has(item.lifecycleStatus)) {
    return item.lifecycleStatus;
  }
  switch (item.workflowStage) {
    case 'published':
    case 'valide':
      return 'published';
    case 'approved':
      return 'approved';
    case 'under_review':
    case 'en_cours':
      return 'under_review';
    case 'pending':
    case 'soumis':
      return 'pending';
    case 'rejected':
    case 'rejete':
      return 'rejected';
    case 'archived':
    case 'archive':
      return 'archived';
    case 'draft':
    case 'brouillon':
    default:
      break;
  }
  if (item.status === 'valide') return 'published';
  if (item.status === 'en_attente') return 'pending';
  if (item.status === 'archive') return 'archived';
  return 'draft';
}

function seedKnowledgeItems(): ExtendedKnowledgeItem[] {
  return FICTIVE_TEST_KNOWLEDGE.map((item) => {
    const lifecycleStatus: PublicationLifecycleStatus =
      item.status === 'valide'
        ? 'published'
        : item.status === 'en_attente'
          ? 'pending'
          : item.status === 'archive'
            ? 'archived'
            : 'draft';
    return {
      ...item,
      lifecycleStatus,
      workflowStage: lifecycleStatus,
      indexingStatus: 'not_indexed',
    };
  });
}

function createEmptyStore(): TeacherStoreData {
  return {
    schemaVersion: 3,
    domains: structuredClone(INITIAL_DOMAINS),
    users: [],
    sessions: [],
    knowledgeItems: seedKnowledgeItems(),
    formulas: [],
    documents: [],
    learningRequests: [],
    auditLogs: [],
    studentRevisions: [],
    studentAttempts: [],
    studentQuizzes: [],
    exams: [],
    examQuestionsBank: [],
    examAttempts: [],
    academicYears: [],
    classes: [],
    classGroups: [],
    classMemberships: [],
    groupMemberships: [],
    classJoinRequests: [],
    teacherAssignments: [],
    inviteCodes: [],
    classAnnouncements: [],
    conversations: [],
    messages: [],
    pedagogicalQuestions: [],
    notifications: [],
    messageReports: [],
    moderationActions: [],
    studentNotes: [],
    studentSheets: [],
    studentPersonalDocs: [],
    studentFolders: [],
    studentFavorites: [],
    studentCalendarEvents: [],
    studentTasks: [],
    guestUsage: {},
    savedConversations: {},
    errorLogs: [],
  };
}

function ensureStoreDirectory(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadStoreFromDisk(): TeacherStoreData {
  ensureStoreDirectory();
  if (!fs.existsSync(STORE_PATH)) {
    const initial = createEmptyStore();
    saveStoreToDisk(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<TeacherStoreData>;
    return {
      schemaVersion: 3,
      domains: Array.isArray(parsed.domains) && parsed.domains.length > 0
        ? parsed.domains
        : structuredClone(INITIAL_DOMAINS),
      users: Array.isArray(parsed.users) ? parsed.users : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      knowledgeItems: Array.isArray(parsed.knowledgeItems)
        ? parsed.knowledgeItems
        : seedKnowledgeItems(),
      formulas: Array.isArray(parsed.formulas) ? parsed.formulas : [],
      documents: Array.isArray(parsed.documents) ? parsed.documents : [],
      learningRequests: Array.isArray(parsed.learningRequests) ? parsed.learningRequests : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      studentRevisions: Array.isArray(parsed.studentRevisions) ? parsed.studentRevisions : [],
      studentAttempts: Array.isArray(parsed.studentAttempts) ? parsed.studentAttempts : [],
      studentQuizzes: Array.isArray(parsed.studentQuizzes) ? parsed.studentQuizzes : [],
      exams: Array.isArray(parsed.exams) ? parsed.exams : [],
      examQuestionsBank: Array.isArray(parsed.examQuestionsBank) ? parsed.examQuestionsBank : [],
      examAttempts: Array.isArray(parsed.examAttempts) ? parsed.examAttempts : [],
      academicYears: Array.isArray(parsed.academicYears) ? parsed.academicYears : [],
      classes: Array.isArray(parsed.classes) ? parsed.classes : [],
      classGroups: Array.isArray(parsed.classGroups) ? parsed.classGroups : [],
      classMemberships: Array.isArray(parsed.classMemberships) ? parsed.classMemberships : [],
      groupMemberships: Array.isArray(parsed.groupMemberships) ? parsed.groupMemberships : [],
      classJoinRequests: Array.isArray(parsed.classJoinRequests) ? parsed.classJoinRequests : [],
      teacherAssignments: Array.isArray(parsed.teacherAssignments) ? parsed.teacherAssignments : [],
      inviteCodes: Array.isArray(parsed.inviteCodes) ? parsed.inviteCodes : [],
      classAnnouncements: Array.isArray(parsed.classAnnouncements) ? parsed.classAnnouncements : [],
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      pedagogicalQuestions: Array.isArray(parsed.pedagogicalQuestions) ? parsed.pedagogicalQuestions : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      messageReports: Array.isArray(parsed.messageReports) ? parsed.messageReports : [],
      moderationActions: Array.isArray(parsed.moderationActions) ? parsed.moderationActions : [],
      studentNotes: Array.isArray(parsed.studentNotes) ? parsed.studentNotes : [],
      studentSheets: Array.isArray(parsed.studentSheets) ? parsed.studentSheets : [],
      studentPersonalDocs: Array.isArray(parsed.studentPersonalDocs) ? parsed.studentPersonalDocs : [],
      studentFolders: Array.isArray(parsed.studentFolders) ? parsed.studentFolders : [],
      studentFavorites: Array.isArray(parsed.studentFavorites) ? parsed.studentFavorites : [],
      studentCalendarEvents: Array.isArray(parsed.studentCalendarEvents) ? parsed.studentCalendarEvents : [],
      studentTasks: Array.isArray(parsed.studentTasks) ? parsed.studentTasks : [],
      guestUsage:
        parsed.guestUsage && typeof parsed.guestUsage === 'object' && !Array.isArray(parsed.guestUsage)
          ? parsed.guestUsage
          : {},
      savedConversations:
        parsed.savedConversations &&
        typeof parsed.savedConversations === 'object' &&
        !Array.isArray(parsed.savedConversations)
          ? parsed.savedConversations
          : {},
      errorLogs: Array.isArray(parsed.errorLogs) ? parsed.errorLogs : [],
    };
  } catch (err) {
    console.error('[2i-store] Erreur de lecture du fichier store, réinitialisation sûre:', err);
    const fallback = createEmptyStore();
    saveStoreToDisk(fallback);
    return fallback;
  }
}

function saveStoreToDisk(data: TeacherStoreData): void {
  ensureStoreDirectory();
  const tmpPath = path.resolve(DATA_DIR, `.2i-store.${process.pid}.${Date.now()}.tmp`);
  if (!tmpPath.startsWith(DATA_DIR + path.sep) || !STORE_PATH.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Chemin de stockage invalide.');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

/**
 * Real file-backed persistent server store (atomic JSON writes) for Step 3.
 * Unified behind KnowledgeRepository so Step 2 chat & library immediately reflect
 * teacher contributions validated by the principal admin.
 * Easily swappable for Cloudflare D1 in production.
 */
class PersistentTeacherStore implements KnowledgeRepository {
  readonly backendName = 'server-json-file-provisional';
  readonly isCloudflareConnected = false;

  private data: TeacherStoreData;
  private envAdminReady = false;

  constructor() {
    this.data = loadStoreFromDisk();
    this.migrateAndNormalizeItems();
    this.pruneExpiredSessions();
    this.syncSearchIndexOnStartup();
  }

  /**
   * Losslessly migrates existing JSON records to the normalized 7-stage lifecycle
   * and populates moderatorId/moderatorName/publishedAt when legacy validatedBy exists.
   */
  private migrateAndNormalizeItems(): void {
    let changed = false;
    for (const domain of this.data.domains) {
      if (domain.active === undefined) {
        domain.active = true;
        changed = true;
      }
      if (!Array.isArray(domain.subdomains)) {
        domain.subdomains = [];
        changed = true;
      }
      if (!Array.isArray(domain.chapters)) {
        domain.chapters = [];
        changed = true;
      }
    }

    const usersByName = new Map(
      this.data.users.map((u) => [u.fullName.trim().toLowerCase(), u]),
    );

    for (const item of this.data.knowledgeItems) {
      const lifecycle = resolveLifecycleStatus(item);
      if (item.lifecycleStatus !== lifecycle) {
        item.lifecycleStatus = lifecycle;
        changed = true;
      }
      const expectedLegacyStatus = mapLifecycleToLegacyStatus(lifecycle);
      if (item.status !== expectedLegacyStatus) {
        item.status = expectedLegacyStatus;
        changed = true;
      }
      if (item.workflowStage !== lifecycle) {
        item.workflowStage = lifecycle;
        changed = true;
      }
      if (lifecycle === 'published') {
        if (!item.moderatorName && item.validatedBy) {
          item.moderatorName = item.validatedBy;
          changed = true;
        }
        if (!item.moderatorId && item.moderatorName) {
          const matchedUser = usersByName.get(item.moderatorName.trim().toLowerCase());
          if (matchedUser) {
            item.moderatorId = matchedUser.id;
            changed = true;
          }
        }
        if (!item.publishedAt && (item.validatedAt || item.updatedAt)) {
          item.publishedAt = item.validatedAt ?? item.updatedAt;
          changed = true;
        }
      }
      if (!item.indexingStatus) {
        item.indexingStatus = 'not_indexed';
        changed = true;
      }
    }

    // Lossless migration for Step 4 imported documents
    for (const doc of this.data.documents) {
      if (!doc.documentCategory) {
        if (doc.extractionStatus === 'erreur') doc.documentCategory = 'error';
        else if (
          doc.proposedConcepts.length > 0 &&
          doc.proposedConcepts.every((c) => Boolean(c.convertedKnowledgeId))
        ) {
          doc.documentCategory = 'processed';
        } else if (doc.proposedConcepts.length > 0) {
          doc.documentCategory = 'pending_review';
        } else {
          doc.documentCategory = 'imported';
        }
        changed = true;
      }
      if (!Array.isArray(doc.extractionWarnings)) {
        doc.extractionWarnings = doc.extractionNote ? [doc.extractionNote] : [];
        changed = true;
      }
      if (!Array.isArray(doc.chapters)) {
        doc.chapters = [];
        changed = true;
      }
      if (!Array.isArray(doc.extractedTables)) {
        doc.extractedTables = [];
        changed = true;
      }
      if (!Array.isArray(doc.processingLogs)) {
        doc.processingLogs = [];
        changed = true;
      }
      if (!Array.isArray(doc.pageUnits)) {
        doc.pageUnits = [];
        changed = true;
      }
      if (!doc.processingState) {
        if (doc.extractionStatus === 'erreur') doc.processingState = 'error';
        else if (
          doc.pageUnits.length > 0 &&
          doc.pageUnits.every((u) => u.status === 'done')
        ) {
          doc.processingState = 'completed';
        } else if (doc.extractionStatus === 'partiel') {
          doc.processingState = 'partial';
        } else {
          doc.processingState = 'completed';
        }
        changed = true;
      }
      if (typeof doc.pagesRemaining !== 'number') {
        const total = doc.pageCount ?? doc.pageUnits.length ?? 0;
        const done = doc.pagesProcessed ?? 0;
        doc.pagesRemaining = Math.max(0, total - done);
        changed = true;
      }
      for (const c of doc.proposedConcepts) {
        if (!c.workflowStatus) {
          c.workflowStatus = c.convertedKnowledgeStatus ?? 'draft';
          changed = true;
        }
      }
    }

    if (changed) {
      this.persist();
    }
  }

  private syncSearchIndexOnStartup(): void {
    const sync = centralSearchIndex.rebuildAll(this.data.knowledgeItems);
    let changed = false;
    for (const item of this.data.knowledgeItems) {
      if (item.lifecycleStatus === 'published') {
        if (sync.indexedIds.has(item.id)) {
          const entry = centralSearchIndex.getEntry(item.id);
          item.indexingStatus = 'indexed';
          item.indexedAt = entry?.indexedAt;
          item.indexingError = undefined;
          changed = true;
        } else if (sync.errorsById.has(item.id)) {
          item.indexingStatus = 'error';
          item.indexingError = sync.errorsById.get(item.id);
          changed = true;
        }
      } else if (item.indexingStatus === 'indexed') {
        item.indexingStatus = 'not_indexed';
        item.indexedAt = undefined;
        changed = true;
      }
    }
    if (changed) {
      this.persist();
    }
    this.exportPublishedSnapshot();
  }

  private exportPublishedSnapshot(): void {
    try {
      if (!fs.existsSync(KNOWLEDGE_DIR)) {
        fs.mkdirSync(KNOWLEDGE_DIR, { recursive: true });
      }
      const activeDomains = this.data.domains.filter((d) => d.active !== false);
      const activeDomainIds = new Set(activeDomains.map((d) => d.id));
      const publishedItems: KnowledgeItem[] = this.data.knowledgeItems
        .filter((item) => isItemPublished(item) && activeDomainIds.has(item.domainId))
        .map((item) => ({
          id: item.id,
          code: item.code,
          type: item.type,
          title: item.title,
          domainId: item.domainId,
          subdomainId: item.subdomainId,
          chapter: item.chapter,
          definition: item.definition,
          detailedExplanation: item.detailedExplanation,
          importance: item.importance,
          advantages: item.advantages,
          disadvantages: item.disadvantages,
          formulas: item.formulas,
          variables: item.variables,
          practicalExamples: item.practicalExamples,
          applications: item.applications,
          exercises: item.exercises,
          corrections: item.corrections,
          sources: item.sources,
          synonyms: item.synonyms,
          technicalTerms: item.technicalTerms,
          relatedKnowledgeIds: Array.isArray(item.relatedKnowledgeIds) ? item.relatedKnowledgeIds : [],
          author: item.author,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
          status: item.status,
          lifecycleStatus: item.lifecycleStatus,
          moderatorId: item.moderatorId,
          moderatorName: item.moderatorName,
          publishedAt: item.publishedAt,
          version: item.version,
          isTestData: item.isTestData,
          missingCoverageTopics: item.missingCoverageTopics,
          sourceDocumentId: item.sourceDocumentId,
          sourceDocumentName: item.sourceDocumentName,
          sourcePage: item.sourcePage,
        }));

      const snapshot = {
        generatedAt: new Date().toISOString(),
        domains: activeDomains,
        items: publishedItems,
      };
      const tmpPath = path.resolve(KNOWLEDGE_DIR, `.publishedSnapshot.${process.pid}.${Date.now()}.tmp`);
      fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf8');
      fs.renameSync(tmpPath, PUBLISHED_SNAPSHOT_PATH);
    } catch (err) {
      console.error('[2i-store] Impossible d’exporter publishedSnapshot.json:', err);
    }
  }

  private persist(): void {
    saveStoreToDisk(this.data);
  }

  private pruneExpiredSessions(): void {
    const now = Date.now();
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter(
      (s) => new Date(s.expiresAt).getTime() > now,
    );
    if (this.data.sessions.length !== before) {
      this.persist();
    }
  }

  /**
   * Optional environment-configured principal admin seeding.
   * Never seeds random unreachable passwords or hardcoded defaults!
   */
  async ensureEnvAdminIfConfigured(): Promise<void> {
    if (this.envAdminReady) return;
    this.envAdminReady = true;

    const envEmail = process.env.ADMIN_INITIAL_EMAIL?.trim().toLowerCase();
    const envPassword = process.env.ADMIN_INITIAL_PASSWORD?.trim();
    if (!envEmail || !envPassword || !isAuthorizedAdminEmail(envEmail)) return;

    const existing = this.data.users.find((u) => u.email === envEmail);
    const passwordHash = await hashPassword(envPassword);
    const now = new Date().toISOString();

    if (existing) {
      existing.role = 'admin_principal';
      existing.active = true;
      existing.passwordHash = passwordHash;
      existing.updatedAt = now;
    } else {
      this.data.users.push({
        id: genId('usr'),
        email: envEmail,
        fullName: 'Administrateur Principal',
        role: 'admin_principal',
        passwordHash,
        domainIds: this.data.domains.map((d) => d.id),
        active: true,
        createdAt: now,
        updatedAt: now,
      });
    }
    this.persist();
  }

  hasAnyAdmin(): boolean {
    return this.data.users.some((u) => isAuthorizedAdmin(u) && u.active);
  }

  isEnvAdminConfigured(): boolean {
    const envEmail = process.env.ADMIN_INITIAL_EMAIL?.trim().toLowerCase();
    return Boolean(
      envEmail && isAuthorizedAdminEmail(envEmail) && process.env.ADMIN_INITIAL_PASSWORD?.trim(),
    );
  }

  addAuditLog(entry: Omit<AuditLogRecord, 'id' | 'createdAt'>): AuditLogRecord {
    const record: AuditLogRecord = {
      id: genId('log'),
      createdAt: new Date().toISOString(),
      ...entry,
    };
    this.data.auditLogs.unshift(record);
    if (this.data.auditLogs.length > 500) {
      this.data.auditLogs = this.data.auditLogs.slice(0, 500);
    }
    this.persist();
    return record;
  }

  addTechnicalErrorLog(
    entry: Omit<TechnicalErrorLogRecord, 'id' | 'timestamp'>,
  ): TechnicalErrorLogRecord {
    if (!Array.isArray(this.data.errorLogs)) {
      this.data.errorLogs = [];
    }
    const record: TechnicalErrorLogRecord = {
      id: genId('err'),
      timestamp: new Date().toISOString(),
      errorType: String(entry.errorType || 'UNKNOWN_ERROR').slice(0, 80),
      endpoint: String(entry.endpoint || '/api/chat').slice(0, 120),
      httpStatus: Number.isFinite(entry.httpStatus) ? entry.httpStatus : 500,
      step: String(entry.step || 'unknown').slice(0, 80),
      message: redactSensitiveText(entry.message),
      actorType: entry.actorType ?? 'system',
    };
    this.data.errorLogs.unshift(record);
    if (this.data.errorLogs.length > 200) {
      this.data.errorLogs = this.data.errorLogs.slice(0, 200);
    }
    this.persist();
    return record;
  }

  listTechnicalErrorLogs(limit = 100): TechnicalErrorLogRecord[] {
    const list = Array.isArray(this.data.errorLogs) ? this.data.errorLogs : [];
    return list.slice(0, Math.max(1, Math.min(limit, 200)));
  }

  // --- Auth & Users ---
  async bootstrapAdmin(email: string, fullName: string, password: string): Promise<{
    user: PublicUser;
    token: string;
  }> {
    if (this.hasAnyAdmin() || this.isEnvAdminConfigured()) {
      throw new Error('BOOTSTRAP_LOCKED');
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!isAuthorizedAdminEmail(cleanEmail)) {
      throw new Error('ADMIN_EMAIL_FORBIDDEN');
    }
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(password);

    const admin: UserRecord = {
      id: genId('usr'),
      email: cleanEmail,
      fullName: fullName.trim() || 'Administrateur Principal',
      role: 'admin_principal',
      passwordHash,
      domainIds: this.data.domains.map((d) => d.id),
      active: true,
      bio: 'Administrateur principal de 2i AI Student',
      createdAt: now,
      updatedAt: now,
    };

    this.data.users.push(admin);
    const token = this.createSession(admin.id);
    this.addAuditLog({
      actorId: admin.id,
      actorName: admin.fullName,
      actorRole: admin.role,
      action: 'admin_bootstrap',
      targetType: 'auth',
      targetId: admin.id,
      targetLabel: admin.email,
      details: 'Création initiale du compte administrateur principal.',
    });

    return { user: toPublicUser(admin), token };
  }

  async login(email: string, password: string): Promise<{ user: PublicUser; token: string } | null> {
    await this.ensureEnvAdminIfConfigured();
    const cleanEmail = email.trim().toLowerCase();
    const user = this.data.users.find((u) => u.email === cleanEmail);
    if (!user || !user.active) return null;

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) return null;

    const token = this.createSession(user.id);
    this.addAuditLog({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      action: 'login',
      targetType: 'auth',
      targetId: user.id,
      targetLabel: user.email,
    });
    return { user: toPublicUser(user), token };
  }

  async registerStudent(input: {
    email: string;
    fullName: string;
    password: string;
  }): Promise<{ user: PublicUser; token: string }> {
    const cleanEmail = input.email.trim().toLowerCase();
    if (isAuthorizedAdminEmail(cleanEmail) || this.data.users.some((u) => u.email === cleanEmail)) {
      throw new Error('EMAIL_EXISTS');
    }
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(input.password);
    const student: UserRecord = {
      id: genId('stu'),
      email: cleanEmail,
      fullName: input.fullName.trim(),
      role: 'etudiant',
      passwordHash,
      domainIds: this.data.domains.map((d) => d.id),
      active: true,
      bio: 'Compte étudiant 2i AI Student',
      createdAt: now,
      updatedAt: now,
    };
    this.data.users.push(student);
    const token = this.createSession(student.id);
    this.addAuditLog({
      actorId: student.id,
      actorName: student.fullName,
      actorRole: student.role,
      action: 'student_registered',
      targetType: 'auth',
      targetId: student.id,
      targetLabel: student.email,
      details: 'Création d’un compte étudiant.',
    });
    return { user: toPublicUser(student), token };
  }

  private createSession(userId: string): string {
    this.pruneExpiredSessions();
    const token = generateSessionToken();
    this.data.sessions.push({
      tokenHash: hashSessionToken(token),
      userId,
      createdAt: new Date().toISOString(),
      expiresAt: getSessionExpiryIso(),
    });
    this.persist();
    return token;
  }

  resolveUserByTokenHash(tokenHash: string): PublicUser | null {
    const now = Date.now();
    const session = this.data.sessions.find((s) => s.tokenHash === tokenHash);
    if (!session) return null;
    if (new Date(session.expiresAt).getTime() <= now) {
      this.data.sessions = this.data.sessions.filter((s) => s.tokenHash !== tokenHash);
      this.persist();
      return null;
    }
    const user = this.data.users.find((u) => u.id === session.userId);
    if (!user || !user.active) return null;
    return toPublicUser(user);
  }

  revokeSession(tokenHash: string): void {
    this.data.sessions = this.data.sessions.filter((s) => s.tokenHash !== tokenHash);
    this.persist();
  }

  listUsers(): PublicUser[] {
    return this.data.users.map(toPublicUser);
  }

  async createTeacher(
    actor: PublicUser,
    input: {
      email: string;
      fullName: string;
      password: string;
      domainIds: string[];
      bio?: string;
    },
  ): Promise<PublicUser> {
    const cleanEmail = input.email.trim().toLowerCase();
    if (isAuthorizedAdminEmail(cleanEmail) || this.data.users.some((u) => u.email === cleanEmail)) {
      throw new Error('EMAIL_EXISTS');
    }
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(input.password);
    const teacher: UserRecord = {
      id: genId('usr'),
      email: cleanEmail,
      fullName: input.fullName.trim(),
      role: 'enseignant',
      passwordHash,
      domainIds: input.domainIds.filter((id) => this.data.domains.some((d) => d.id === id)),
      active: true,
      bio: input.bio?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };
    this.data.users.push(teacher);
    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'teacher_created',
      targetType: 'teacher',
      targetId: teacher.id,
      targetLabel: `${teacher.fullName} (${teacher.email})`,
      details: `Domaines attribués : ${teacher.domainIds.join(', ') || 'aucun'}.`,
    });
    return toPublicUser(teacher);
  }

  updateTeacher(
    actor: PublicUser,
    teacherId: string,
    patch: {
      fullName?: string;
      domainIds?: string[];
      active?: boolean;
      bio?: string;
    },
  ): PublicUser | null {
    const user = this.data.users.find((u) => u.id === teacherId);
    if (!user) return null;
    if (isAuthorizedAdmin(user) && patch.active === false) {
      throw new Error('CANNOT_DEACTIVATE_ADMIN');
    }

    if (typeof patch.fullName === 'string' && patch.fullName.trim()) {
      user.fullName = patch.fullName.trim();
    }
    if (Array.isArray(patch.domainIds)) {
      user.domainIds = patch.domainIds.filter((id) => this.data.domains.some((d) => d.id === id));
    }
    if (typeof patch.bio === 'string') {
      user.bio = patch.bio.trim() || undefined;
    }
    if (typeof patch.active === 'boolean') {
      user.active = patch.active;
      if (!patch.active) {
        this.data.sessions = this.data.sessions.filter((s) => s.userId !== user.id);
      }
    }
    user.updatedAt = new Date().toISOString();

    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: patch.active === false ? 'teacher_deactivated' : 'teacher_updated',
      targetType: 'teacher',
      targetId: user.id,
      targetLabel: `${user.fullName} (${user.email})`,
      details: `Actif : ${user.active ? 'oui' : 'non'} · Domaines : ${user.domainIds.join(', ') || 'aucun'}.`,
    });

    return toPublicUser(user);
  }

  getTeacherContributions(teacherId: string): {
    knowledge: ExtendedKnowledgeItem[];
    formulas: FormulaRecord[];
    documents: ImportedDocumentRecord[];
    history: AuditLogRecord[];
  } {
    return {
      knowledge: this.data.knowledgeItems.filter((k) => k.authorId === teacherId),
      formulas: this.data.formulas.filter((f) => f.authorId === teacherId),
      documents: this.data.documents.filter((d) => d.authorId === teacherId),
      history: this.data.auditLogs.filter(
        (l) => l.actorId === teacherId || l.targetId === teacherId,
      ),
    };
  }

  // --- KnowledgeRepository (used by Step 2 search & student library) ---
  async listDomains(options?: { includeInactive?: boolean }): Promise<DomainNode[]> {
    const includeInactive = options?.includeInactive === true;
    return this.data.domains
      .filter((d) => includeInactive || d.active !== false)
      .map((d) => ({
        ...d,
        active: d.active !== false,
        subdomains: Array.isArray(d.subdomains) ? d.subdomains : [],
        chapters: Array.isArray(d.chapters) ? d.chapters : [],
      }))
      .sort((a, b) => a.order - b.order);
  }

  async listItems(options?: {
    domainId?: string;
    subdomainId?: string;
    statuses?: KnowledgeStatus[];
  }): Promise<KnowledgeItem[]> {
    const allowedStatuses = options?.statuses ? new Set(options.statuses) : null;
    return this.data.knowledgeItems.filter((item) => {
      if (options?.domainId && item.domainId !== options.domainId) return false;
      if (options?.subdomainId && item.subdomainId !== options.subdomainId) return false;
      if (allowedStatuses && !allowedStatuses.has(item.status)) return false;
      return true;
    });
  }

  async getItemById(id: string): Promise<KnowledgeItem | null> {
    return this.data.knowledgeItems.find((item) => item.id === id || item.code === id) ?? null;
  }

  async countByStatus(): Promise<Record<KnowledgeStatus, number>> {
    const counts: Record<KnowledgeStatus, number> = {
      brouillon: 0,
      en_attente: 0,
      valide: 0,
      archive: 0,
    };
    for (const item of this.data.knowledgeItems) {
      counts[item.status] += 1;
    }
    return counts;
  }

  // --- Domains & Chapters management (Admin) ---
  addDomain(actor: PublicUser, name: string, code: string, description: string): DomainNode {
    const id = normalizeText(name).replace(/\s+/g, '-');
    if (!id || this.data.domains.some((d) => d.id === id)) {
      throw new Error('DOMAIN_EXISTS');
    }
    const domain: DomainNode = {
      id,
      code: code.trim().toUpperCase().slice(0, 5) || id.slice(0, 3).toUpperCase(),
      name: name.trim(),
      description: description.trim(),
      order: this.data.domains.length + 1,
      active: true,
      subdomains: [],
      chapters: [],
    };
    this.data.domains.push(domain);
    for (const u of this.data.users) {
      if (u.role === 'admin_principal' && !u.domainIds.includes(domain.id)) {
        u.domainIds.push(domain.id);
      }
    }
    centralSearchIndex.bumpCacheVersion();
    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'domain_created',
      targetType: 'domain',
      targetId: domain.id,
      targetLabel: domain.name,
    });
    this.exportPublishedSnapshot();
    return domain;
  }

  updateDomain(
    actor: PublicUser,
    domainId: string,
    patch: { name?: string; code?: string; description?: string; active?: boolean },
  ): DomainNode {
    const domain = this.data.domains.find((d) => d.id === domainId);
    if (!domain) throw new Error('DOMAIN_NOT_FOUND');

    if (typeof patch.name === 'string') {
      const cleanName = patch.name.trim();
      if (!cleanName) throw new Error('INVALID_DOMAIN_NAME');
      const normNew = normalizeText(cleanName);
      const conflict = this.data.domains.some(
        (d) => d.id !== domainId && normalizeText(d.name) === normNew,
      );
      if (conflict) throw new Error('DOMAIN_EXISTS');
      domain.name = cleanName;
    }
    if (typeof patch.code === 'string' && patch.code.trim()) {
      domain.code = patch.code.trim().toUpperCase().slice(0, 5);
    }
    if (typeof patch.description === 'string') {
      domain.description = patch.description.trim();
    }
    if (typeof patch.active === 'boolean') {
      domain.active = patch.active;
    }

    centralSearchIndex.rebuildAll(this.data.knowledgeItems);
    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action:
        patch.active === false
          ? 'domain_disabled'
          : patch.active === true
            ? 'domain_enabled'
            : 'domain_updated',
      targetType: 'domain',
      targetId: domain.id,
      targetLabel: domain.name,
    });
    this.exportPublishedSnapshot();
    return {
      ...domain,
      active: domain.active !== false,
      subdomains: Array.isArray(domain.subdomains) ? domain.subdomains : [],
      chapters: Array.isArray(domain.chapters) ? domain.chapters : [],
    };
  }

  deleteDomain(
    actor: PublicUser,
    domainId: string,
    options?: { force?: boolean },
  ): { deletedDomainName: string; removedItemsCount: number } {
    const idx = this.data.domains.findIndex((d) => d.id === domainId);
    if (idx === -1) throw new Error('DOMAIN_NOT_FOUND');
    const domain = this.data.domains[idx];

    const linkedKnowledgeCount = this.data.knowledgeItems.filter(
      (k) => k.domainId === domainId,
    ).length;
    const linkedFormulasCount = this.data.formulas.filter((f) => f.domainId === domainId).length;
    const linkedDocsCount = this.data.documents.filter((d) => d.domainId === domainId).length;
    const totalLinked = linkedKnowledgeCount + linkedFormulasCount + linkedDocsCount;

    if (totalLinked > 0 && !options?.force) {
      throw new Error('DOMAIN_IN_USE');
    }

    this.data.domains.splice(idx, 1);
    this.data.domains.forEach((d, orderIdx) => {
      d.order = orderIdx + 1;
    });

    if (options?.force && totalLinked > 0) {
      this.data.knowledgeItems = this.data.knowledgeItems.filter((k) => k.domainId !== domainId);
      this.data.formulas = this.data.formulas.filter((f) => f.domainId !== domainId);
      this.data.documents = this.data.documents.filter((d) => d.domainId !== domainId);
    }

    for (const u of this.data.users) {
      u.domainIds = u.domainIds.filter((id) => id !== domainId);
    }

    centralSearchIndex.rebuildAll(this.data.knowledgeItems);
    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'domain_deleted',
      targetType: 'domain',
      targetId: domainId,
      targetLabel: domain.name,
      details: totalLinked > 0 ? `${totalLinked} élément(s) associé(s) supprimé(s)` : undefined,
    });
    this.exportPublishedSnapshot();
    return { deletedDomainName: domain.name, removedItemsCount: totalLinked };
  }

  addSubdomain(
    actor: PublicUser,
    domainId: string,
    name: string,
    description: string,
  ): SubdomainNode {
    const domain = this.data.domains.find((d) => d.id === domainId);
    if (!domain) throw new Error('DOMAIN_NOT_FOUND');
    const subId = `${domainId.slice(0, 3)}-${normalizeText(name).replace(/\s+/g, '-')}`;
    if (domain.subdomains.some((s) => s.id === subId)) {
      throw new Error('SUBDOMAIN_EXISTS');
    }
    const sub: SubdomainNode = {
      id: subId,
      domainId,
      name: name.trim(),
      description: description.trim(),
      order: domain.subdomains.length + 1,
    };
    domain.subdomains.push(sub);
    centralSearchIndex.bumpCacheVersion();
    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'subdomain_created',
      targetType: 'domain',
      targetId: sub.id,
      targetLabel: `${domain.name} / ${sub.name}`,
    });
    this.exportPublishedSnapshot();
    return sub;
  }

  addChapter(actor: PublicUser, domainId: string, name: string): DomainChapterNode {
    const domain = this.data.domains.find((d) => d.id === domainId);
    if (!domain) throw new Error('DOMAIN_NOT_FOUND');
    if (!Array.isArray(domain.chapters)) domain.chapters = [];

    const cleanName = name.trim();
    const normName = normalizeText(cleanName);
    if (!cleanName || !normName) throw new Error('INVALID_CHAPTER_NAME');

    if (domain.chapters.some((c) => normalizeText(c.name) === normName)) {
      throw new Error('CHAPTER_EXISTS');
    }

    const chapterNode: DomainChapterNode = {
      id: `${domainId.slice(0, 4)}-ch-${normalizeText(cleanName).replace(/\s+/g, '-').slice(0, 36)}-${crypto.randomBytes(2).toString('hex')}`,
      domainId,
      name: cleanName,
      order: domain.chapters.length + 1,
    };
    domain.chapters.push(chapterNode);
    centralSearchIndex.bumpCacheVersion();
    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'chapter_created',
      targetType: 'domain',
      targetId: chapterNode.id,
      targetLabel: `${domain.name} / ${chapterNode.name}`,
    });
    return chapterNode;
  }

  deleteChapter(actor: PublicUser, domainId: string, chapterId: string): void {
    const domain = this.data.domains.find((d) => d.id === domainId);
    if (!domain || !Array.isArray(domain.chapters)) throw new Error('DOMAIN_NOT_FOUND');
    const idx = domain.chapters.findIndex((c) => c.id === chapterId);
    if (idx === -1) throw new Error('CHAPTER_NOT_FOUND');
    const [removed] = domain.chapters.splice(idx, 1);
    domain.chapters.forEach((c, i) => {
      c.order = i + 1;
    });
    centralSearchIndex.bumpCacheVersion();
    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'chapter_deleted',
      targetType: 'domain',
      targetId: chapterId,
      targetLabel: `${domain.name} / ${removed.name}`,
    });
    this.exportPublishedSnapshot();
  }

  // --- Teacher Knowledge CRUD & Workflow ---
  listAllExtendedKnowledge(): ExtendedKnowledgeItem[] {
    return [...this.data.knowledgeItems].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
  }

  getExtendedKnowledgeById(id: string): ExtendedKnowledgeItem | null {
    return this.data.knowledgeItems.find((k) => k.id === id || k.code === id) ?? null;
  }

  createKnowledge(
    actor: PublicUser,
    payload: Omit<
      ExtendedKnowledgeItem,
      | 'id'
      | 'code'
      | 'createdAt'
      | 'updatedAt'
      | 'status'
      | 'workflowStage'
      | 'lifecycleStatus'
      | 'indexingStatus'
      | 'version'
      | 'author'
      | 'authorId'
      | 'isTestData'
    > & { submitImmediately?: boolean; learningRequestId?: string },
  ): ExtendedKnowledgeItem {
    const domain = this.data.domains.find((d) => d.id === payload.domainId);
    const domainCode = domain?.code ?? 'KNW';
    const seq = String(this.data.knowledgeItems.length + 1).padStart(3, '0');
    const now = new Date().toISOString();

    // Teachers can NEVER directly set `published` — only draft or pending!
    const lifecycleStatus: PublicationLifecycleStatus = payload.submitImmediately
      ? 'pending'
      : 'draft';
    const status = mapLifecycleToLegacyStatus(lifecycleStatus);

    const record: ExtendedKnowledgeItem = {
      id: genId('knw'),
      code: `KNW-${domainCode}-${seq}`,
      type: payload.type || 'concept',
      title: payload.title.trim(),
      domainId: payload.domainId,
      subdomainId: payload.subdomainId,
      chapter: payload.chapter.trim(),
      definition: payload.definition.trim(),
      detailedExplanation: payload.detailedExplanation.trim(),
      importance: payload.importance?.trim() || undefined,
      formulas: payload.formulas ?? [],
      variables: payload.variables ?? [],
      practicalExamples: payload.practicalExamples ?? [],
      applications: payload.applications ?? [],
      advantages: payload.advantages ?? [],
      disadvantages: payload.disadvantages ?? [],
      exercises: payload.exercises ?? [],
      corrections: payload.corrections ?? [],
      sources: payload.sources ?? [],
      synonyms: payload.synonyms ?? [],
      technicalTerms: payload.technicalTerms ?? [],
      relatedKnowledgeIds: payload.relatedKnowledgeIds ?? [],
      missingCoverageTopics: payload.missingCoverageTopics,
      documentKeysR2: payload.documentKeysR2,
      sourceDocumentId: payload.sourceDocumentId,
      sourceDocumentName: payload.sourceDocumentName,
      sourcePage: payload.sourcePage,
      author: actor.fullName,
      authorId: actor.id,
      createdAt: now,
      updatedAt: now,
      status,
      lifecycleStatus,
      workflowStage: lifecycleStatus,
      indexingStatus: 'not_indexed',
      version: 1,
      isTestData: false,
    };

    this.data.knowledgeItems.unshift(record);

    if (payload.learningRequestId) {
      const req = this.data.learningRequests.find((r) => r.id === payload.learningRequestId);
      if (req) {
        req.status = 'en_cours';
        req.linkedKnowledgeId = record.id;
        req.updatedAt = now;
      }
    }

    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: payload.submitImmediately ? 'knowledge_created_submitted' : 'knowledge_created_draft',
      targetType: 'knowledge',
      targetId: record.id,
      targetLabel: `${record.code} — ${record.title}`,
      details: `Statut initial : ${record.workflowStage}.`,
    });

    return record;
  }

  updateKnowledge(
    actor: PublicUser,
    id: string,
    patch: Partial<ExtendedKnowledgeItem> & { submitImmediately?: boolean },
  ): { item: ExtendedKnowledgeItem; createdNewVersion: boolean } {
    const existing = this.data.knowledgeItems.find((k) => k.id === id);
    if (!existing) throw new Error('NOT_FOUND');

    // Ownership check: teachers can only edit their own contributions
    if (actor.role !== 'admin_principal' && existing.authorId !== actor.id) {
      throw new Error('FORBIDDEN_NOT_OWNER');
    }

    const now = new Date().toISOString();

    // Modifying a PUBLISHED knowledge item ALWAYS creates a new version pending validation!
    if (existing.lifecycleStatus === 'published' || existing.status === 'valide') {
      const nextVersion = existing.version + 1;
      const lifecycleStatus: PublicationLifecycleStatus = patch.submitImmediately
        ? 'pending'
        : 'draft';
      const newVersionItem: ExtendedKnowledgeItem = {
        ...existing,
        ...patch,
        id: genId('knw'),
        code: `${existing.code.replace(/-V\d+$/, '')}-V${nextVersion}`,
        version: nextVersion,
        parentVersionId: existing.id,
        author: actor.fullName,
        authorId: actor.id,
        status: mapLifecycleToLegacyStatus(lifecycleStatus),
        lifecycleStatus,
        workflowStage: lifecycleStatus,
        rejectionReason: undefined,
        validatedBy: undefined,
        validatedAt: undefined,
        moderatorId: undefined,
        moderatorName: undefined,
        publishedAt: undefined,
        indexingStatus: 'not_indexed',
        indexedAt: undefined,
        indexingError: undefined,
        createdAt: now,
        updatedAt: now,
      };
      this.data.knowledgeItems.unshift(newVersionItem);
      this.addAuditLog({
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        action: 'knowledge_new_version',
        targetType: 'knowledge',
        targetId: newVersionItem.id,
        targetLabel: `${newVersionItem.code} — ${newVersionItem.title}`,
        details: `Nouvelle version v${nextVersion} créée à partir de ${existing.code} (statut : ${lifecycleStatus}).`,
      });
      return { item: newVersionItem, createdNewVersion: true };
    }

    // Editing a non-published item updates it in place (never auto-publishing!)
    const nextLifecycle: PublicationLifecycleStatus = patch.submitImmediately
      ? 'pending'
      : existing.lifecycleStatus === 'rejected'
        ? 'draft'
        : existing.lifecycleStatus;
    const allowedFields: Array<keyof ExtendedKnowledgeItem> = [
      'title',
      'type',
      'domainId',
      'subdomainId',
      'chapter',
      'definition',
      'detailedExplanation',
      'importance',
      'formulas',
      'variables',
      'practicalExamples',
      'applications',
      'advantages',
      'disadvantages',
      'exercises',
      'corrections',
      'sources',
      'synonyms',
      'technicalTerms',
    ];
    for (const key of allowedFields) {
      if (patch[key] !== undefined) {
        (existing as unknown as Record<string, unknown>)[key] = patch[key];
      }
    }
    existing.lifecycleStatus = nextLifecycle;
    existing.workflowStage = nextLifecycle;
    existing.status = mapLifecycleToLegacyStatus(nextLifecycle);
    existing.updatedAt = now;
    if (nextLifecycle === 'pending') existing.rejectionReason = undefined;

    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: patch.submitImmediately ? 'knowledge_submitted' : 'knowledge_updated',
      targetType: 'knowledge',
      targetId: existing.id,
      targetLabel: `${existing.code} — ${existing.title}`,
      details: `Statut : ${existing.lifecycleStatus}.`,
    });

    return { item: existing, createdNewVersion: false };
  }

  submitKnowledge(actor: PublicUser, id: string): ExtendedKnowledgeItem {
    const existing = this.data.knowledgeItems.find((k) => k.id === id);
    if (!existing) throw new Error('NOT_FOUND');
    if (actor.role !== 'admin_principal' && existing.authorId !== actor.id) {
      throw new Error('FORBIDDEN_NOT_OWNER');
    }
    if (existing.lifecycleStatus === 'published') {
      throw new Error('ALREADY_VALIDATED');
    }
    existing.lifecycleStatus = 'pending';
    existing.workflowStage = 'pending';
    existing.status = 'en_attente';
    existing.rejectionReason = undefined;
    existing.updatedAt = new Date().toISOString();

    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'knowledge_submitted',
      targetType: 'knowledge',
      targetId: existing.id,
      targetLabel: `${existing.code} — ${existing.title}`,
    });
    // Sync status back to any linked document proposedConcepts entry
    this.syncConceptStatusFromKnowledge(existing);

    return existing;
  }

  private syncConceptStatusFromKnowledge(item: ExtendedKnowledgeItem): void {
    let conceptStatus: ConceptWorkflowStatus = 'draft';
    if (item.lifecycleStatus === 'published') conceptStatus = 'published';
    else if (
      item.lifecycleStatus === 'pending' ||
      item.lifecycleStatus === 'under_review' ||
      item.lifecycleStatus === 'approved'
    ) {
      conceptStatus = 'pending';
    } else if (item.lifecycleStatus === 'rejected') conceptStatus = 'rejected';
    else if (item.lifecycleStatus === 'archived') conceptStatus = 'archived';

    let modified = false;
    for (const doc of this.data.documents) {
      for (const c of doc.proposedConcepts) {
        if (c.convertedKnowledgeId === item.id) {
          c.workflowStatus = conceptStatus;
          c.convertedKnowledgeStatus = conceptStatus;
          if (conceptStatus === 'published') {
            c.moderatorId = item.moderatorId;
            c.moderatorName = item.moderatorName;
            c.publishedAt = item.publishedAt;
            c.rejectionReason = undefined;
          } else if (conceptStatus === 'rejected') {
            c.rejectionReason = item.rejectionReason;
          } else if (conceptStatus === 'pending') {
            c.rejectionReason = undefined;
          }
          doc.documentCategory = this.computeDocumentCategory(doc);
          doc.updatedAt = new Date().toISOString();
          modified = true;
        }
      }
    }
    if (modified) this.persist();
  }

  /**
   * Validation & publication action STRICTLY reserved for admin_principal.
   * Publishing executes the 6-step pipeline and verifies search indexing before confirming.
   */
  reviewKnowledge(
    actor: PublicUser,
    id: string,
    action: 'start_review' | 'approve' | 'publish' | 'validate' | 'reject' | 'archive',
    rejectionReason?: string,
  ): ExtendedKnowledgeItem {
    if (actor.role !== 'admin_principal') {
      throw new Error('ADMIN_ONLY');
    }
    const existing = this.data.knowledgeItems.find((k) => k.id === id);
    if (!existing) throw new Error('NOT_FOUND');

    const now = new Date().toISOString();

    if (action === 'start_review') {
      existing.lifecycleStatus = 'under_review';
      existing.workflowStage = 'under_review';
      existing.status = 'en_attente';
      existing.indexingStatus = 'not_indexed';
      existing.indexedAt = undefined;
      centralSearchIndex.removeItem(existing.id);
    } else if (action === 'approve') {
      existing.lifecycleStatus = 'approved';
      existing.workflowStage = 'approved';
      existing.status = 'en_attente';
      existing.validatedBy = actor.fullName;
      existing.moderatorId = actor.id;
      existing.moderatorName = actor.fullName;
      existing.validatedAt = now;
      existing.rejectionReason = undefined;
      existing.indexingStatus = 'not_indexed';
      existing.indexedAt = undefined;
      centralSearchIndex.removeItem(existing.id);
    } else if (action === 'publish' || action === 'validate') {
      // 1 & 2. Record definitive content & moderator/publication metadata
      existing.lifecycleStatus = 'published';
      existing.workflowStage = 'published';
      existing.status = 'valide';
      existing.validatedBy = actor.fullName;
      existing.moderatorId = actor.id;
      existing.moderatorName = actor.fullName;
      if (!existing.validatedAt) existing.validatedAt = now;
      existing.publishedAt = now;
      existing.rejectionReason = undefined;
      existing.updatedAt = now;

      // 3. Persist before indexing & verify status === 'published'
      this.persist();
      if (existing.lifecycleStatus !== 'published') {
        throw new Error('PUBLICATION_STATUS_INVALID');
      }

      // 4. Trigger immediate indexing into the central search index (zero restart required)
      const indexResult = centralSearchIndex.indexItem(existing);

      // 5. Confirm indexing succeeded (never claim availability if indexing failed!)
      if (!indexResult.ok) {
        existing.indexingStatus = 'error';
        existing.indexingError = indexResult.error ?? 'Échec de l’indexation.';
        existing.indexedAt = undefined;
        this.persist();
        this.addAuditLog({
          actorId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'knowledge_index_error',
          targetType: 'knowledge',
          targetId: existing.id,
          targetLabel: `${existing.code} — ${existing.title}`,
          details: existing.indexingError,
        });
        throw new Error(`INDEXING_FAILED:${existing.indexingError}`);
      }

      existing.indexingStatus = 'indexed';
      existing.indexedAt = indexResult.indexedAt;
      existing.indexingError = undefined;

      // 6. If this is a newer version of a previously published item, archive the superseded version & remove it from index
      if (existing.parentVersionId) {
        const parent = this.data.knowledgeItems.find((k) => k.id === existing.parentVersionId);
        if (parent && parent.lifecycleStatus === 'published') {
          parent.lifecycleStatus = 'archived';
          parent.workflowStage = 'archived';
          parent.status = 'archive';
          parent.indexingStatus = 'not_indexed';
          parent.indexedAt = undefined;
          parent.updatedAt = now;
          centralSearchIndex.removeItem(parent.id);
        }
      }

      // Mark linked learning request as treated
      for (const req of this.data.learningRequests) {
        if (req.linkedKnowledgeId === existing.id) {
          req.status = 'traitee';
          req.updatedAt = now;
        }
      }
    } else if (action === 'reject') {
      existing.lifecycleStatus = 'rejected';
      existing.workflowStage = 'rejected';
      existing.status = 'brouillon';
      existing.rejectionReason = rejectionReason?.trim() || 'Révision pédagogique demandée.';
      existing.indexingStatus = 'not_indexed';
      existing.indexedAt = undefined;
      centralSearchIndex.removeItem(existing.id);
    } else if (action === 'archive') {
      existing.lifecycleStatus = 'archived';
      existing.workflowStage = 'archived';
      existing.status = 'archive';
      existing.indexingStatus = 'not_indexed';
      existing.indexedAt = undefined;
      centralSearchIndex.removeItem(existing.id);
    }
    existing.updatedAt = now;

    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: `knowledge_${action === 'validate' ? 'publish' : action}`,
      targetType: 'knowledge',
      targetId: existing.id,
      targetLabel: `${existing.code} — ${existing.title}`,
      rejectionReason: action === 'reject' ? existing.rejectionReason : undefined,
      details:
        action === 'publish' || action === 'validate'
          ? `Version v${existing.version} publiée et indexée (mod/${actor.fullName}).`
          : action === 'reject'
            ? `Motif : ${existing.rejectionReason}`
            : action === 'archive'
              ? 'Archivée et retirée immédiatement du moteur de recherche.'
              : undefined,
    });
    this.exportPublishedSnapshot();

    return existing;
  }

  /** Admin reindex for a single published item or full rebuild */
  reindexKnowledge(actor: PublicUser, itemId?: string) {
    if (actor.role !== 'admin_principal') {
      throw new Error('ADMIN_ONLY');
    }

    if (itemId) {
      const item = this.data.knowledgeItems.find((k) => k.id === itemId || k.code === itemId);
      if (!item) throw new Error('NOT_FOUND');
      if (item.lifecycleStatus !== 'published') {
        throw new Error('NOT_PUBLISHED');
      }
      const res = centralSearchIndex.indexItem(item);
      if (!res.ok) {
        item.indexingStatus = 'error';
        item.indexingError = res.error;
        item.indexedAt = undefined;
        this.persist();
        throw new Error(`INDEXING_FAILED:${res.error}`);
      }
      item.indexingStatus = 'indexed';
      item.indexedAt = res.indexedAt;
      item.indexingError = undefined;
      this.addAuditLog({
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        action: 'knowledge_reindexed',
        targetType: 'knowledge',
        targetId: item.id,
        targetLabel: `${item.code} — ${item.title}`,
      });
      this.exportPublishedSnapshot();
      return { ok: true, item, diagnostics: centralSearchIndex.getDiagnostics() };
    }

    const rebuild = centralSearchIndex.rebuildAll(this.data.knowledgeItems);
    for (const item of this.data.knowledgeItems) {
      if (item.lifecycleStatus === 'published') {
        if (rebuild.indexedIds.has(item.id)) {
          item.indexingStatus = 'indexed';
          item.indexedAt = centralSearchIndex.getEntry(item.id)?.indexedAt;
          item.indexingError = undefined;
        } else {
          item.indexingStatus = 'error';
          item.indexingError = rebuild.errorsById.get(item.id) ?? 'Non indexée.';
          item.indexedAt = undefined;
        }
      } else {
        item.indexingStatus = 'not_indexed';
        item.indexedAt = undefined;
      }
    }
    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'knowledge_full_reindex',
      targetType: 'knowledge',
      details: `${rebuild.indexedCount} indexée(s), ${rebuild.errorCount} erreur(s).`,
    });
    this.exportPublishedSnapshot();
    return {
      ok: rebuild.errorCount === 0,
      indexedCount: rebuild.indexedCount,
      errorCount: rebuild.errorCount,
      diagnostics: centralSearchIndex.getDiagnostics(),
    };
  }

  getBrainDiagnostics() {
    const diag = centralSearchIndex.getDiagnostics();
    const allItems = this.data.knowledgeItems;
    const publishedItems = allItems.filter((k) => k.lifecycleStatus === 'published');
    const indexedItems = publishedItems.filter((k) => centralSearchIndex.hasItem(k.id));
    const nonIndexedItems = publishedItems.filter((k) => !centralSearchIndex.hasItem(k.id));

    return {
      totalKnowledge: allItems.length,
      publishedCount: publishedItems.length,
      indexedCount: indexedItems.length,
      nonIndexedCount: nonIndexedItems.length,
      lastPublicationAt: diag.lastPublicationAt,
      lastSyncAt: diag.lastSyncAt,
      engineStatus: diag.engineStatus,
      searchMode: 'hybrid_lexical_graph',
      queryCacheVersion: diag.queryCacheVersion,
      storageBackend: this.backendName,
      cloudflareConnected: this.isCloudflareConnected,
      errors: diag.errors,
      publishedItems: publishedItems.map((k) => ({
        id: k.id,
        code: k.code,
        title: k.title,
        domainId: k.domainId,
        version: k.version,
        lifecycleStatus: k.lifecycleStatus,
        author: k.author,
        moderatorName: k.moderatorName ?? null,
        publishedAt: k.publishedAt ?? null,
        indexingStatus: centralSearchIndex.hasItem(k.id) ? 'indexed' : k.indexingStatus,
        indexedAt: centralSearchIndex.getEntry(k.id)?.indexedAt ?? k.indexedAt ?? null,
        indexingError: k.indexingError ?? null,
      })),
    };
  }

  // --- Formulas ---
  listFormulas(): FormulaRecord[] {
    return [...this.data.formulas].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
  }

  createFormula(
    actor: PublicUser,
    input: Omit<FormulaRecord, 'id' | 'authorId' | 'authorName' | 'status' | 'createdAt' | 'updatedAt'>,
  ): FormulaRecord {
    const now = new Date().toISOString();
    const record: FormulaRecord = {
      id: genId('frm'),
      ...input,
      authorId: actor.id,
      authorName: actor.fullName,
      status: actor.role === 'admin_principal' ? 'valide' : 'en_attente',
      createdAt: now,
      updatedAt: now,
    };
    this.data.formulas.unshift(record);
    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'formula_created',
      targetType: 'formula',
      targetId: record.id,
      targetLabel: record.name,
    });
    return record;
  }

  deleteFormula(actor: PublicUser, id: string): boolean {
    const target = this.data.formulas.find((f) => f.id === id);
    if (!target) return false;
    if (actor.role !== 'admin_principal' && target.authorId !== actor.id) {
      throw new Error('FORBIDDEN_NOT_OWNER');
    }
    this.data.formulas = this.data.formulas.filter((f) => f.id !== id);
    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'formula_deleted',
      targetType: 'formula',
      targetId: id,
      targetLabel: target.name,
    });
    return true;
  }

  // --- Imported Documents (Step 4: Document Learning) ---
  private computeDocumentCategory(doc: ImportedDocumentRecord): DocumentCategory {
    if (doc.documentCategory === 'archived') return 'archived';
    if (doc.processingState === 'processing' || doc.processingState === 'queued') return 'analyzing';
    if (doc.processingState === 'error' || doc.extractionStatus === 'erreur') return 'error';
    if (doc.proposedConcepts.length > 0) {
      const allResolved = doc.proposedConcepts.every((c) => {
        const st = c.workflowStatus ?? c.convertedKnowledgeStatus ?? 'draft';
        return st === 'published' || st === 'archived';
      });
      return allResolved && doc.processingState === 'completed' ? 'processed' : 'pending_review';
    }
    if (doc.processingState === 'paused' || doc.processingState === 'partial') {
      return 'pending_review';
    }
    return 'imported';
  }

  private recomputeDocumentProgress(doc: ImportedDocumentRecord): void {
    const units = doc.pageUnits ?? [];
    if (units.length === 0) return;

    const doneCount = units.filter((u) => u.status === 'done').length;
    const errorCount = units.filter((u) => u.status === 'error').length;
    const processingCount = units.filter((u) => u.status === 'processing').length;
    const remainingCount = units.length - doneCount;

    doc.pageCount = units.length;
    doc.pagesProcessed = doneCount;
    doc.pagesRemaining = remainingCount;

    // STRICT: NEVER mark completed if ANY unit is remaining or in error!
    if (processingCount > 0) {
      doc.processingState = 'processing';
      doc.extractionStatus = 'partiel';
    } else if (doneCount === units.length && errorCount === 0) {
      doc.processingState = 'completed';
      doc.extractionStatus = 'extrait';
      doc.extractionNote = undefined;
    } else if (doneCount === 0 && errorCount === units.length) {
      doc.processingState = 'error';
      doc.extractionStatus = 'erreur';
      doc.extractionNote = `Échec sur toutes les ${errorCount} unité(s).`;
    } else if (doc.processingState === 'paused' && remainingCount > 0) {
      doc.extractionStatus = 'partiel';
      doc.extractionNote = `Analyse en pause : ${doneCount}/${units.length} unité(s) traitée(s).`;
    } else if (errorCount > 0) {
      doc.processingState = 'partial';
      doc.extractionStatus = 'partiel';
      doc.extractionNote = `${doneCount}/${units.length} unité(s) traitée(s), ${errorCount} erreur(s) à réessayer.`;
    } else if (doneCount === 0) {
      doc.processingState = 'queued';
      doc.extractionStatus = 'partiel';
    } else {
      doc.processingState = 'partial';
      doc.extractionStatus = 'partiel';
      doc.extractionNote = `${doneCount}/${units.length} unité(s) traitée(s), ${remainingCount} restante(s).`;
    }
  }

  private pushDocLog(
    doc: ImportedDocumentRecord,
    step: string,
    status: DocumentProcessingLog['status'],
    message: string,
  ): void {
    if (!Array.isArray(doc.processingLogs)) doc.processingLogs = [];
    doc.processingLogs.push({
      id: genId('plog'),
      step,
      status,
      message,
      timestamp: new Date().toISOString(),
    });
    if (doc.processingLogs.length > 200) {
      doc.processingLogs = doc.processingLogs.slice(-200);
    }
  }

  listDocuments(category?: DocumentCategory): ImportedDocumentRecord[] {
    const items = [...this.data.documents].sort(
      (a, b) =>
        new Date(b.updatedAt ?? b.createdAt).getTime() -
        new Date(a.updatedAt ?? a.createdAt).getTime(),
    );
    if (!category) return items;
    return items.filter((d) => (d.documentCategory ?? this.computeDocumentCategory(d)) === category);
  }

  getDocumentCategoryCounts(): Record<DocumentCategory, number> {
    const counts: Record<DocumentCategory, number> = {
      imported: 0,
      analyzing: 0,
      pending_review: 0,
      processed: 0,
      archived: 0,
      error: 0,
    };
    for (const d of this.data.documents) {
      const cat = d.documentCategory ?? this.computeDocumentCategory(d);
      counts[cat] += 1;
    }
    return counts;
  }

  /**
   * 9 required metrics for the Tableau de bord documentaire.
   */
  getDocumentDashboardStats() {
    const docs = this.data.documents.filter((d) => d.documentCategory !== 'archived');
    let analyzingDocuments = 0;
    let completedDocuments = 0;
    let extractedConcepts = 0;
    let pendingConcepts = 0;
    let publishedConcepts = 0;
    let rejectedConcepts = 0;
    let unprocessedPages = 0;
    let errorCount = 0;

    for (const d of docs) {
      const state = d.processingState ?? (d.extractionStatus === 'erreur' ? 'error' : d.extractionStatus === 'partiel' ? 'partial' : 'completed');
      if (state === 'queued' || state === 'processing' || state === 'paused' || state === 'partial') {
        analyzingDocuments += 1;
      } else if (state === 'completed') {
        completedDocuments += 1;
      } else if (state === 'error') {
        errorCount += 1;
      }

      if (typeof d.pagesRemaining === 'number') {
        unprocessedPages += d.pagesRemaining;
      } else if (Array.isArray(d.pageUnits) && d.pageUnits.length > 0) {
        unprocessedPages += d.pageUnits.filter((u) => u.status !== 'done').length;
      }

      if (Array.isArray(d.pageUnits)) {
        errorCount += d.pageUnits.filter((u) => u.status === 'error').length;
      }

      for (const c of d.proposedConcepts) {
        extractedConcepts += 1;
        const st = c.workflowStatus ?? c.convertedKnowledgeStatus ?? 'draft';
        if (st === 'pending') pendingConcepts += 1;
        else if (st === 'published') publishedConcepts += 1;
        else if (st === 'rejected') rejectedConcepts += 1;
      }
    }

    return {
      importedDocuments: docs.length,
      analyzingDocuments,
      completedDocuments,
      extractedConcepts,
      pendingConcepts,
      publishedConcepts,
      rejectedConcepts,
      unprocessedPages,
      errorCount,
    };
  }

  getDocumentById(id: string): ImportedDocumentRecord | null {
    return this.data.documents.find((d) => d.id === id) ?? null;
  }

  findDocumentBySha256(sha256: string): ImportedDocumentRecord | null {
    if (!sha256) return null;
    return (
      this.data.documents.find(
        (d) => d.sha256 === sha256 && d.documentCategory !== 'archived',
      ) ?? null
    );
  }

  addDocument(
    actor: PublicUser,
    doc: Omit<ImportedDocumentRecord, 'id' | 'authorId' | 'authorName' | 'createdAt'>,
    forcedId?: string,
  ): ImportedDocumentRecord {
    const now = new Date().toISOString();
    const record: ImportedDocumentRecord = {
      id: forcedId ?? genId('doc'),
      ...doc,
      authorId: actor.id,
      authorName: actor.fullName,
      createdAt: now,
      updatedAt: now,
      extractionWarnings: doc.extractionWarnings ?? [],
      chapters: doc.chapters ?? [],
      extractedTables: doc.extractedTables ?? [],
      processingLogs: doc.processingLogs ?? [],
    };
    // Attach document provenance to each extracted notion
    record.proposedConcepts = record.proposedConcepts.map((c) => ({
      ...c,
      sourceDocumentId: record.id,
      sourceDocumentName: record.filename,
    }));
    record.documentCategory = doc.documentCategory ?? this.computeDocumentCategory(record);

    this.data.documents.unshift(record);
    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'document_imported',
      targetType: 'document',
      targetId: record.id,
      targetLabel: record.filename,
      details: `Extraction : ${record.extractionStatus} · ${record.proposedConcepts.length} notion(s) proposée(s) · ${record.extractedTables?.length ?? 0} tableau(x).`,
    });
    return record;
  }

  resetDocumentForReprocess(
    actor: PublicUser,
    docId: string,
    pageUnits: DocumentPageUnit[],
    extractedTables: ImportedDocumentRecord['extractedTables'],
    warnings: string[],
    totalExtractedChars: number,
    preview: string,
    logs: DocumentProcessingLog[],
  ): ImportedDocumentRecord | null {
    const doc = this.getDocumentById(docId);
    if (!doc) return null;
    if (actor.role !== 'admin_principal' && doc.authorId !== actor.id) {
      throw new Error('FORBIDDEN_NOT_OWNER');
    }

    doc.pageUnits = pageUnits;
    doc.pageCount = pageUnits.length;
    doc.pagesProcessed = 0;
    doc.pagesRemaining = pageUnits.length;
    doc.processingState = 'queued';
    doc.extractionStatus = 'partiel';
    doc.extractionNote = `0/${pageUnits.length} unité(s) analysée(s) — prêt pour l'analyse progressive.`;
    doc.extractionWarnings = warnings;
    doc.extractedTables = extractedTables;
    doc.totalExtractedChars = totalExtractedChars;
    doc.extractedTextPreview = preview;
    doc.chapters = [];
    doc.proposedConcepts = [];
    doc.ocrUsed = false;
    doc.analysisMode = 'gemini_structured';
    doc.processingLogs = [...(doc.processingLogs ?? []), ...logs].slice(-200);
    doc.documentCategory = 'analyzing';
    doc.updatedAt = new Date().toISOString();

    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'document_reprocess_queued',
      targetType: 'document',
      targetId: doc.id,
      targetLabel: doc.filename,
      details: `${pageUnits.length} unité(s) prêtes pour analyse progressive.`,
    });
    return doc;
  }

  markDocumentUnitsProcessing(docId: string, unitIndices: number[]): ImportedDocumentRecord | null {
    const doc = this.getDocumentById(docId);
    if (!doc || !Array.isArray(doc.pageUnits)) return doc;
    const set = new Set(unitIndices);
    for (const u of doc.pageUnits) {
      if (set.has(u.index)) {
        u.status = 'processing';
        u.attempts = (u.attempts ?? 0) + 1;
        u.error = undefined;
      }
    }
    doc.processingState = 'processing';
    doc.documentCategory = 'analyzing';
    doc.updatedAt = new Date().toISOString();
    this.persist();
    return doc;
  }

  applyProcessedBatch(
    docId: string,
    batchResults: Array<{
      unitIndex: number;
      pageLabel: string;
      ok: boolean;
      error?: string;
      chapters: ImportedDocumentRecord['chapters'];
      concepts: ProposedConcept[];
      tables: ImportedDocumentRecord['extractedTables'];
      extractedChars: number;
      ocrUsed: boolean;
      warnings: string[];
      extractedTextPreview?: string;
    }>,
  ): ImportedDocumentRecord | null {
    const doc = this.getDocumentById(docId);
    if (!doc) return null;
    if (!Array.isArray(doc.pageUnits)) doc.pageUnits = [];
    if (!Array.isArray(doc.chapters)) doc.chapters = [];
    if (!Array.isArray(doc.extractedTables)) doc.extractedTables = [];
    if (!Array.isArray(doc.extractionWarnings)) doc.extractionWarnings = [];

    const existingChapterKeys = new Set(
      doc.chapters.map((ch) => normalizeText(ch.title)),
    );
    const existingConceptKeys = new Set(
      doc.proposedConcepts.map(
        (c) => `${normalizeText(c.title)}::${normalizeText(c.sourcePage ?? '')}`,
      ),
    );
    const existingTableKeys = new Set(
      doc.extractedTables.map((t) => `${t.page ?? ''}::${t.markdown.slice(0, 80)}`),
    );

    const now = new Date().toISOString();
    let batchAddedConcepts = 0;
    let batchErrors = 0;

    for (const res of batchResults) {
      const unit = doc.pageUnits.find((u) => u.index === res.unitIndex);
      if (unit) {
        unit.status = res.ok ? 'done' : 'error';
        unit.error = res.ok ? undefined : res.error || 'Erreur d’analyse';
        unit.conceptsCount = res.concepts.length;
        unit.processedAt = now;
        if (res.extractedChars > 0 && unit.charCount === 0) {
          unit.charCount = res.extractedChars;
          doc.totalExtractedChars = (doc.totalExtractedChars ?? 0) + res.extractedChars;
        }
      }

      if (res.ocrUsed) doc.ocrUsed = true;
      for (const w of res.warnings) {
        if (!doc.extractionWarnings.includes(w)) doc.extractionWarnings.push(w);
      }

      if (!res.ok) {
        batchErrors += 1;
        this.pushDocLog(
          doc,
          `analyse_page_${res.pageLabel}`,
          'error',
          `Page ${res.pageLabel} en erreur : ${res.error || 'Échec inconnu'}.`,
        );
        continue;
      }

      if (res.extractedTextPreview && doc.extractedTextPreview.length < 6000) {
        const prefix = doc.extractedTextPreview.startsWith('Document PDF détecté')
          ? ''
          : `${doc.extractedTextPreview}\n\n`;
        doc.extractedTextPreview = `${prefix}${res.extractedTextPreview}`.slice(0, 6000);
      }

      for (const tbl of res.tables ?? []) {
        const tKey = `${tbl.page ?? ''}::${tbl.markdown.slice(0, 80)}`;
        if (!existingTableKeys.has(tKey)) {
          existingTableKeys.add(tKey);
          doc.extractedTables.push(tbl);
        }
      }

      for (const ch of res.chapters ?? []) {
        const cKey = normalizeText(ch.title);
        if (cKey && !existingChapterKeys.has(cKey)) {
          existingChapterKeys.add(cKey);
          doc.chapters.push(ch);
        }
      }

      for (const c of res.concepts ?? []) {
        const key = `${normalizeText(c.title)}::${normalizeText(c.sourcePage ?? '')}`;
        if (!existingConceptKeys.has(key)) {
          existingConceptKeys.add(key);
          doc.proposedConcepts.push({
            ...c,
            sourceDocumentId: doc.id,
            sourceDocumentName: doc.filename,
            workflowStatus: 'draft',
            orderIndex: typeof c.orderIndex === 'number' ? c.orderIndex : doc.proposedConcepts.length,
          });
          batchAddedConcepts += 1;
        }
      }

      this.pushDocLog(
        doc,
        `analyse_page_${res.pageLabel}`,
        'ok',
        `Page ${res.pageLabel} analysée : ${res.concepts.length} notion(s) extraite(s).`,
      );
    }

    // Keep notions in original document order
    doc.proposedConcepts.sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
    doc.analysisMode = 'gemini_structured';

    // Recompute exact progress (reset processingState from 'processing' so recompute sets accurate final/partial state)
    if (doc.processingState === 'processing') doc.processingState = 'partial';
    this.recomputeDocumentProgress(doc);
    doc.documentCategory = this.computeDocumentCategory(doc);
    doc.updatedAt = now;

    if (batchErrors > 0 && batchAddedConcepts === 0) {
      doc.extractionNote = `${batchErrors} erreur(s) lors du dernier lot.`;
    }

    this.persist();
    return doc;
  }

  pauseDocumentProcessing(actor: PublicUser, docId: string): ImportedDocumentRecord | null {
    const doc = this.getDocumentById(docId);
    if (!doc) return null;
    if (actor.role !== 'admin_principal' && doc.authorId !== actor.id) {
      throw new Error('FORBIDDEN_NOT_OWNER');
    }
    if (doc.processingState !== 'completed') {
      if (Array.isArray(doc.pageUnits)) {
        for (const u of doc.pageUnits) {
          if (u.status === 'processing') u.status = 'pending';
        }
      }
      doc.processingState = 'paused';
      this.recomputeDocumentProgress(doc);
      doc.documentCategory = this.computeDocumentCategory(doc);
      doc.updatedAt = new Date().toISOString();
      this.pushDocLog(doc, 'pause', 'warning', `Analyse mise en pause par ${actor.fullName}.`);
      this.persist();
    }
    return doc;
  }

  updateDocumentCategory(
    actor: PublicUser,
    docId: string,
    category: DocumentCategory,
  ): ImportedDocumentRecord | null {
    const doc = this.getDocumentById(docId);
    if (!doc) return null;
    if (actor.role !== 'admin_principal' && doc.authorId !== actor.id) {
      throw new Error('FORBIDDEN_NOT_OWNER');
    }
    doc.documentCategory = category;
    doc.updatedAt = new Date().toISOString();
    this.pushDocLog(
      doc,
      'statut_document',
      'ok',
      `Catégorie changée vers « ${category} » par ${actor.fullName}.`,
    );
    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: category === 'archived' ? 'document_archived' : 'document_updated',
      targetType: 'document',
      targetId: doc.id,
      targetLabel: doc.filename,
      details: `Statut documentaire : ${category}.`,
    });
    return doc;
  }

  addDocumentConcept(
    actor: PublicUser,
    docId: string,
    concept: Omit<ProposedConcept, 'id' | 'sourceDocumentId' | 'sourceDocumentName'>,
  ): { doc: ImportedDocumentRecord; concept: ProposedConcept } | null {
    const doc = this.getDocumentById(docId);
    if (!doc) return null;
    if (actor.role !== 'admin_principal' && doc.authorId !== actor.id) {
      throw new Error('FORBIDDEN_NOT_OWNER');
    }
    const created: ProposedConcept = {
      ...concept,
      id: genId('prop'),
      domainId: concept.domainId || doc.domainId,
      chapter: concept.chapter?.trim() || doc.chapter,
      sourceDocumentId: doc.id,
      sourceDocumentName: doc.filename,
      confidence: concept.confidence ?? 'elevee',
      workflowStatus: 'draft',
      orderIndex: doc.proposedConcepts.length,
    };
    doc.proposedConcepts.push(created);
    doc.documentCategory = this.computeDocumentCategory(doc);
    doc.updatedAt = new Date().toISOString();
    this.pushDocLog(doc, 'ajout_notion', 'ok', `Notion ajoutée manuellement : « ${created.title} ».`);
    this.persist();
    return { doc, concept: created };
  }

  updateDocumentConcept(
    actor: PublicUser,
    docId: string,
    conceptId: string,
    patch: Partial<ProposedConcept>,
  ): { doc: ImportedDocumentRecord; concept: ProposedConcept } | null {
    const doc = this.getDocumentById(docId);
    if (!doc) return null;
    if (actor.role !== 'admin_principal' && doc.authorId !== actor.id) {
      throw new Error('FORBIDDEN_NOT_OWNER');
    }
    const concept = doc.proposedConcepts.find((c) => c.id === conceptId);
    if (!concept) return null;

    if (typeof patch.title === 'string' && patch.title.trim()) concept.title = patch.title.trim();
    if (typeof patch.domainId === 'string' && patch.domainId.trim()) concept.domainId = patch.domainId.trim();
    if (typeof patch.subdomainId === 'string') concept.subdomainId = patch.subdomainId.trim() || undefined;
    if (typeof patch.chapter === 'string' && patch.chapter.trim()) concept.chapter = patch.chapter.trim();
    if (typeof patch.definition === 'string') concept.definition = patch.definition.trim();
    if (typeof patch.detailedExplanation === 'string') {
      concept.detailedExplanation = patch.detailedExplanation.trim();
    }
    if (typeof patch.sourcePage === 'string') concept.sourcePage = patch.sourcePage.trim() || undefined;
    if (typeof patch.formulaLatex === 'string') concept.formulaLatex = patch.formulaLatex.trim() || undefined;
    if (Array.isArray(patch.formulas)) {
      concept.formulas = patch.formulas;
      concept.formulaLatex = patch.formulas[0]?.latex ?? concept.formulaLatex;
    }
    if (Array.isArray(patch.variables)) concept.variables = patch.variables;
    if (Array.isArray(patch.examples)) concept.examples = patch.examples;
    if (Array.isArray(patch.applications)) concept.applications = patch.applications;
    if (Array.isArray(patch.exercises)) concept.exercises = patch.exercises;
    if (Array.isArray(patch.corrections)) concept.corrections = patch.corrections;
    if (Array.isArray(patch.tablesMarkdown)) concept.tablesMarkdown = patch.tablesMarkdown;
    if (Array.isArray(patch.warnings)) concept.warnings = patch.warnings;
    if (patch.confidence) concept.confidence = patch.confidence;

    // Editing a rejected concept resets it to draft so it can be resubmitted cleanly
    if (concept.workflowStatus === 'rejected') {
      concept.workflowStatus = 'draft';
      concept.convertedKnowledgeStatus = concept.convertedKnowledgeId ? 'draft' : undefined;
      concept.rejectionReason = undefined;
    }

    doc.updatedAt = new Date().toISOString();
    this.pushDocLog(doc, 'correction_notion', 'ok', `Notion modifiée : « ${concept.title} ».`);
    this.persist();
    return { doc, concept };
  }

  deleteDocumentConcept(
    actor: PublicUser,
    docId: string,
    conceptId: string,
  ): ImportedDocumentRecord | null {
    const doc = this.getDocumentById(docId);
    if (!doc) return null;
    if (actor.role !== 'admin_principal' && doc.authorId !== actor.id) {
      throw new Error('FORBIDDEN_NOT_OWNER');
    }
    const target = doc.proposedConcepts.find((c) => c.id === conceptId);
    if (!target) return null;
    doc.proposedConcepts = doc.proposedConcepts.filter((c) => c.id !== conceptId);
    doc.documentCategory = this.computeDocumentCategory(doc);
    doc.updatedAt = new Date().toISOString();
    this.pushDocLog(doc, 'suppression_notion', 'warning', `Extraction supprimée : « ${target.title} ».`);
    this.persist();
    return doc;
  }

  mergeDocumentConcepts(
    actor: PublicUser,
    docId: string,
    conceptIds: string[],
    mergedTitle?: string,
  ): { doc: ImportedDocumentRecord; merged: ProposedConcept } | null {
    const doc = this.getDocumentById(docId);
    if (!doc) return null;
    if (actor.role !== 'admin_principal' && doc.authorId !== actor.id) {
      throw new Error('FORBIDDEN_NOT_OWNER');
    }
    const selected = doc.proposedConcepts.filter(
      (c) => conceptIds.includes(c.id) && (c.workflowStatus ?? 'draft') !== 'published',
    );
    if (selected.length < 2) {
      throw new Error('MIN_TWO_CONCEPTS');
    }
    const first = selected[0];
    const uniquePages = Array.from(
      new Set(selected.map((s) => s.sourcePage).filter((p): p is string => Boolean(p))),
    );
    const merged: ProposedConcept = {
      id: genId('prop'),
      title: mergedTitle?.trim() || first.title,
      domainId: first.domainId || doc.domainId,
      subdomainId: first.subdomainId,
      chapter: first.chapter || doc.chapter,
      definition: selected.map((s) => s.definition).filter(Boolean).join('\n\n'),
      detailedExplanation: selected.map((s) => s.detailedExplanation).filter(Boolean).join('\n\n'),
      formulas: selected.flatMap((s) => s.formulas ?? []),
      formulaLatex: selected.find((s) => s.formulaLatex)?.formulaLatex,
      variables: selected.flatMap((s) => s.variables ?? []),
      examples: selected.flatMap((s) => s.examples ?? []),
      applications: Array.from(new Set(selected.flatMap((s) => s.applications ?? []))),
      exercises: selected.flatMap((s) => s.exercises ?? []),
      corrections: Array.from(new Set(selected.flatMap((s) => s.corrections ?? []))),
      tablesMarkdown: Array.from(new Set(selected.flatMap((s) => s.tablesMarkdown ?? []))),
      sourcePage: uniquePages.length > 0 ? uniquePages.join(', ') : undefined,
      sourceDocumentId: doc.id,
      sourceDocumentName: doc.filename,
      confidence: selected.some((s) => s.confidence === 'faible')
        ? 'faible'
        : selected.some((s) => s.confidence === 'moyenne')
          ? 'moyenne'
          : 'elevee',
      warnings: Array.from(new Set(selected.flatMap((s) => s.warnings ?? []))),
      mergedFromTitles: selected.map((s) => s.title),
      workflowStatus: 'draft',
      orderIndex: first.orderIndex ?? 0,
    };

    const selectedSet = new Set(selected.map((s) => s.id));
    doc.proposedConcepts = [
      ...doc.proposedConcepts.filter((c) => !selectedSet.has(c.id)),
      merged,
    ].sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
    doc.documentCategory = this.computeDocumentCategory(doc);
    doc.updatedAt = new Date().toISOString();
    this.pushDocLog(
      doc,
      'fusion_notions',
      'ok',
      `${selected.length} notions fusionnées en « ${merged.title} ».`,
    );
    this.persist();
    return { doc, merged };
  }

  splitDocumentConcept(
    actor: PublicUser,
    docId: string,
    conceptId: string,
  ): { doc: ImportedDocumentRecord; parts: ProposedConcept[] } | null {
    const doc = this.getDocumentById(docId);
    if (!doc) return null;
    if (actor.role !== 'admin_principal' && doc.authorId !== actor.id) {
      throw new Error('FORBIDDEN_NOT_OWNER');
    }
    const idx = doc.proposedConcepts.findIndex((c) => c.id === conceptId);
    if (idx < 0) return null;
    const orig = doc.proposedConcepts[idx];
    if ((orig.workflowStatus ?? 'draft') === 'published') throw new Error('ALREADY_CONVERTED');

    const rawText = orig.detailedExplanation.trim();
    const paragraphs = rawText.split(/\n{2,}/).filter(Boolean);
    let expA = rawText;
    let expB = '';
    if (paragraphs.length >= 2) {
      const mid = Math.ceil(paragraphs.length / 2);
      expA = paragraphs.slice(0, mid).join('\n\n');
      expB = paragraphs.slice(mid).join('\n\n');
    } else {
      const sentences = rawText.split(/(?<=[.!?])\s+/).filter(Boolean);
      const mid = Math.max(1, Math.ceil(sentences.length / 2));
      expA = sentences.slice(0, mid).join(' ');
      expB = sentences.slice(mid).join(' ');
    }

    const partA: ProposedConcept = {
      ...orig,
      id: genId('prop'),
      title: `${orig.title} (Partie 1)`,
      detailedExplanation: expA,
      workflowStatus: 'draft',
      convertedKnowledgeId: undefined,
      convertedKnowledgeStatus: undefined,
    };
    const partB: ProposedConcept = {
      ...orig,
      id: genId('prop'),
      title: `${orig.title} (Partie 2)`,
      definition: orig.definition,
      detailedExplanation: expB || 'Complète cette seconde partie à partir du document source.',
      formulas: [],
      formulaLatex: undefined,
      examples: [],
      exercises: [],
      workflowStatus: 'draft',
      convertedKnowledgeId: undefined,
      convertedKnowledgeStatus: undefined,
      orderIndex: (orig.orderIndex ?? idx) + 0.5,
    };

    doc.proposedConcepts.splice(idx, 1, partA, partB);
    doc.updatedAt = new Date().toISOString();
    this.pushDocLog(doc, 'decoupage_notion', 'ok', `Notion « ${orig.title} » scindée en 2 fiches indépendantes.`);
    this.persist();
    return { doc, parts: [partA, partB] };
  }

  convertDocumentConceptToKnowledge(
    actor: PublicUser,
    docId: string,
    conceptId: string,
    options?: { submitImmediately?: boolean },
  ): { doc: ImportedDocumentRecord; item: ExtendedKnowledgeItem } | null {
    const doc = this.getDocumentById(docId);
    if (!doc) return null;
    if (actor.role !== 'admin_principal' && doc.authorId !== actor.id) {
      throw new Error('FORBIDDEN_NOT_OWNER');
    }
    const concept = doc.proposedConcepts.find((c) => c.id === conceptId);
    if (!concept) return null;
    if (concept.convertedKnowledgeId) {
      const existing = this.getExtendedKnowledgeById(concept.convertedKnowledgeId);
      if (existing) {
        // Keep central knowledge content fresh if concept was edited before publication
        if (existing.lifecycleStatus !== 'published') {
          const tablesSection =
            concept.tablesMarkdown && concept.tablesMarkdown.length > 0
              ? `\n\n### Tableaux de référence extraits\n${concept.tablesMarkdown.join('\n\n')}`
              : '';
          existing.title = concept.title;
          existing.domainId = concept.domainId || doc.domainId;
          existing.chapter = concept.chapter || doc.chapter;
          existing.definition = concept.definition || concept.title;
          existing.detailedExplanation = `${concept.detailedExplanation}${tablesSection}`.trim();
          existing.sourcePage = concept.sourcePage;
          existing.sourceDocumentId = doc.id;
          existing.sourceDocumentName = doc.filename;
          if (options?.submitImmediately && existing.lifecycleStatus !== 'pending') {
            existing.lifecycleStatus = 'pending';
            existing.workflowStage = 'pending';
            existing.status = 'en_attente';
            existing.rejectionReason = undefined;
            concept.workflowStatus = 'pending';
            concept.convertedKnowledgeStatus = 'pending';
          }
          existing.updatedAt = new Date().toISOString();
          this.persist();
        }
        return { doc, item: existing };
      }
    }

    const domainId = concept.domainId || doc.domainId;
    const domain = this.data.domains.find((d) => d.id === domainId) ?? this.data.domains[0];
    const subdomainId =
      concept.subdomainId && domain?.subdomains.some((s) => s.id === concept.subdomainId)
        ? concept.subdomainId
        : domain?.subdomains[0]?.id ?? '';

    const tablesSection =
      concept.tablesMarkdown && concept.tablesMarkdown.length > 0
        ? `\n\n### Tableaux de référence extraits\n${concept.tablesMarkdown.join('\n\n')}`
        : '';

    const pageRefLabel = concept.sourcePage ? ` — p. ${concept.sourcePage}` : '';
    const created = this.createKnowledge(actor, {
      type: concept.formulas && concept.formulas.length > 0 ? 'formule' : 'concept',
      title: concept.title,
      domainId: domain.id,
      subdomainId,
      chapter: concept.chapter || doc.chapter,
      definition: concept.definition || concept.title,
      detailedExplanation: `${concept.detailedExplanation}${tablesSection}`.trim(),
      formulas:
        concept.formulas && concept.formulas.length > 0
          ? concept.formulas
          : concept.formulaLatex
            ? [{ label: 'Formule extraite', latex: concept.formulaLatex }]
            : [],
      variables: concept.variables ?? [],
      practicalExamples: concept.examples ?? [],
      applications: concept.applications ?? [],
      exercises: concept.exercises ?? [],
      corrections: concept.corrections ?? [],
      sources: [
        {
          id: genId('src'),
          title: doc.filename,
          reference: `${doc.filename}${pageRefLabel}`,
          kind: 'cours',
        },
      ],
      synonyms: [],
      technicalTerms: [],
      relatedKnowledgeIds: [],
      documentKeysR2: doc.r2ObjectKey ? [doc.r2ObjectKey] : undefined,
      sourceDocumentId: doc.id,
      sourceDocumentName: doc.filename,
      sourcePage: concept.sourcePage,
      submitImmediately: options?.submitImmediately === true,
    });

    concept.convertedKnowledgeId = created.id;
    const status: ConceptWorkflowStatus = options?.submitImmediately ? 'pending' : 'draft';
    concept.convertedKnowledgeStatus = status;
    concept.workflowStatus = status;
    concept.rejectionReason = undefined;
    doc.documentCategory = this.computeDocumentCategory(doc);
    doc.updatedAt = new Date().toISOString();
    this.pushDocLog(
      doc,
      'integration_bibliotheque',
      'ok',
      `Notion « ${concept.title} » intégrée en ${status === 'pending' ? 'en attente de validation' : 'brouillon'} (${created.code}).`,
    );
    this.persist();
    return { doc, item: created };
  }

  /**
   * Step D: Submit an extracted notion for moderator validation (teachers & admin).
   */
  submitDocumentConcept(
    actor: PublicUser,
    docId: string,
    conceptId: string,
  ): { doc: ImportedDocumentRecord; item: ExtendedKnowledgeItem; concept: ProposedConcept } | null {
    const converted = this.convertDocumentConceptToKnowledge(actor, docId, conceptId, {
      submitImmediately: true,
    });
    if (!converted) return null;
    const concept = converted.doc.proposedConcepts.find((c) => c.id === conceptId)!;
    if (concept.workflowStatus === 'published') {
      throw new Error('ALREADY_PUBLISHED');
    }
    concept.workflowStatus = 'pending';
    concept.convertedKnowledgeStatus = 'pending';
    concept.rejectionReason = undefined;
    if (converted.item.lifecycleStatus !== 'pending' && converted.item.lifecycleStatus !== 'published') {
      this.submitKnowledge(actor, converted.item.id);
    }
    converted.doc.documentCategory = this.computeDocumentCategory(converted.doc);
    converted.doc.updatedAt = new Date().toISOString();
    this.pushDocLog(
      converted.doc,
      'soumission_notion',
      'ok',
      `Notion « ${concept.title} » soumise pour validation par ${actor.fullName}.`,
    );
    this.persist();
    return { doc: converted.doc, item: converted.item, concept };
  }

  /**
   * Steps E & F: Moderator-only review (publish, reject with reason, or archive).
   * Teachers can NEVER validate/publish/reject their own or other contributions.
   */
  reviewDocumentConcept(
    actor: PublicUser,
    docId: string,
    conceptId: string,
    action: 'publish' | 'reject' | 'archive',
    rejectionReason?: string,
  ): { doc: ImportedDocumentRecord; concept: ProposedConcept; item?: ExtendedKnowledgeItem } | null {
    if (actor.role !== 'admin_principal') {
      throw new Error('FORBIDDEN_ADMIN_ONLY');
    }
    const doc = this.getDocumentById(docId);
    if (!doc) return null;
    const concept = doc.proposedConcepts.find((c) => c.id === conceptId);
    if (!concept) return null;

    if (action === 'reject') {
      const reason = rejectionReason?.trim();
      if (!reason) throw new Error('REJECTION_REASON_REQUIRED');
      concept.workflowStatus = 'rejected';
      concept.rejectionReason = reason;
      if (concept.convertedKnowledgeId) {
        const reviewed = this.reviewKnowledge(actor, concept.convertedKnowledgeId, 'reject', reason);
        concept.convertedKnowledgeStatus = 'rejected';
        this.pushDocLog(
          doc,
          'refus_notion',
          'warning',
          `Notion « ${concept.title} » refusée par ${actor.fullName} : ${reason}`,
        );
        doc.documentCategory = this.computeDocumentCategory(doc);
        doc.updatedAt = new Date().toISOString();
        this.persist();
        return { doc, concept, item: reviewed };
      }
      this.pushDocLog(
        doc,
        'refus_notion',
        'warning',
        `Notion « ${concept.title} » refusée par ${actor.fullName} : ${reason}`,
      );
      doc.documentCategory = this.computeDocumentCategory(doc);
      doc.updatedAt = new Date().toISOString();
      this.persist();
      return { doc, concept };
    }

    if (action === 'archive') {
      concept.workflowStatus = 'archived';
      if (concept.convertedKnowledgeId) {
        const reviewed = this.reviewKnowledge(actor, concept.convertedKnowledgeId, 'archive');
        concept.convertedKnowledgeStatus = 'archived';
        this.pushDocLog(
          doc,
          'archivage_notion',
          'warning',
          `Notion « ${concept.title} » archivée par ${actor.fullName}.`,
        );
        doc.documentCategory = this.computeDocumentCategory(doc);
        doc.updatedAt = new Date().toISOString();
        this.persist();
        return { doc, concept, item: reviewed };
      }
      doc.documentCategory = this.computeDocumentCategory(doc);
      doc.updatedAt = new Date().toISOString();
      this.persist();
      return { doc, concept };
    }

    // action === 'publish'
    const converted = this.convertDocumentConceptToKnowledge(actor, docId, conceptId, {
      submitImmediately: true,
    });
    if (!converted) return null;
    const published = this.reviewKnowledge(actor, converted.item.id, 'publish');
    concept.workflowStatus = 'published';
    concept.convertedKnowledgeStatus = 'published';
    concept.moderatorId = actor.id;
    concept.moderatorName = actor.fullName;
    concept.publishedAt = published.publishedAt;
    concept.rejectionReason = undefined;
    doc.documentCategory = this.computeDocumentCategory(doc);
    doc.updatedAt = new Date().toISOString();
    this.pushDocLog(
      doc,
      'publication_notion',
      'ok',
      `Notion « ${concept.title} » validée, publiée et indexée (mod/${actor.fullName}).`,
    );
    this.persist();
    return { doc, concept, item: published };
  }

  batchValidateDocumentConcepts(
    actor: PublicUser,
    docId: string,
    conceptIds: string[],
    mode: 'draft' | 'submit' | 'publish' | 'reject',
    rejectionReason?: string,
  ): {
    doc: ImportedDocumentRecord;
    items: ExtendedKnowledgeItem[];
    errors: Array<{ conceptId: string; message: string }>;
  } {
    if ((mode === 'publish' || mode === 'reject') && actor.role !== 'admin_principal') {
      throw new Error('FORBIDDEN_ADMIN_ONLY');
    }
    if (mode === 'reject' && !rejectionReason?.trim()) {
      throw new Error('REJECTION_REASON_REQUIRED');
    }
    const doc = this.getDocumentById(docId);
    if (!doc) throw new Error('NOT_FOUND');

    const items: ExtendedKnowledgeItem[] = [];
    const errors: Array<{ conceptId: string; message: string }> = [];

    for (const cid of conceptIds) {
      try {
        if (mode === 'draft') {
          const converted = this.convertDocumentConceptToKnowledge(actor, docId, cid, {
            submitImmediately: false,
          });
          if (!converted) errors.push({ conceptId: cid, message: 'Notion introuvable.' });
          else items.push(converted.item);
        } else if (mode === 'submit') {
          const submitted = this.submitDocumentConcept(actor, docId, cid);
          if (!submitted) errors.push({ conceptId: cid, message: 'Notion introuvable.' });
          else items.push(submitted.item);
        } else if (mode === 'publish') {
          const rev = this.reviewDocumentConcept(actor, docId, cid, 'publish');
          if (!rev || !rev.item) errors.push({ conceptId: cid, message: 'Échec de publication.' });
          else items.push(rev.item);
        } else if (mode === 'reject') {
          const rev = this.reviewDocumentConcept(actor, docId, cid, 'reject', rejectionReason);
          if (!rev) errors.push({ conceptId: cid, message: 'Notion introuvable.' });
          else if (rev.item) items.push(rev.item);
        }
      } catch (err) {
        errors.push({
          conceptId: cid,
          message: err instanceof Error ? err.message : 'Erreur lors du traitement.',
        });
      }
    }

    doc.documentCategory = this.computeDocumentCategory(doc);
    doc.updatedAt = new Date().toISOString();
    const labelMap = {
      draft: 'convertie(s) en brouillon',
      submit: 'soumise(s) pour validation',
      publish: 'publiée(s) et indexée(s)',
      reject: 'refusée(s)',
    };
    this.pushDocLog(
      doc,
      `lot_${mode}`,
      errors.length > 0 ? 'warning' : 'ok',
      `${conceptIds.length - errors.length} notion(s) ${labelMap[mode]}${errors.length > 0 ? ` (${errors.length} erreur(s))` : ''}.`,
    );
    this.persist();
    return { doc, items, errors };
  }

  markConceptConverted(docId: string, conceptId: string, knowledgeId: string): void {
    const doc = this.data.documents.find((d) => d.id === docId);
    if (!doc) return;
    const concept = doc.proposedConcepts.find((c) => c.id === conceptId);
    if (!concept) return;
    concept.convertedKnowledgeId = knowledgeId;
    concept.convertedKnowledgeStatus = 'draft';
    doc.documentCategory = this.computeDocumentCategory(doc);
    doc.updatedAt = new Date().toISOString();
    this.persist();
  }

  // --- Learning Requests (fed directly by Step 2 chat for in-domain ABSENT questions ONLY) ---
  recordLearningRequest(question: string, domainId: string | null, domainName: string | null): void {
    const clean = question.trim();
    if (!clean) return;
    const norm = normalizeText(clean);
    if (!norm) return;

    const now = new Date().toISOString();
    const existing = this.data.learningRequests.find((r) => r.normalizedQuestion === norm);
    if (existing) {
      existing.similarCount += 1;
      existing.updatedAt = now;
      this.persist();
      return;
    }

    const record: LearningRequestRecord = {
      id: genId('lrq'),
      question: clean.slice(0, 500),
      normalizedQuestion: norm,
      domainId,
      domainName,
      similarCount: 1,
      status: 'ouverte',
      createdAt: now,
      updatedAt: now,
    };
    this.data.learningRequests.unshift(record);
    this.persist();
  }

  listLearningRequests(): LearningRequestRecord[] {
    return [...this.data.learningRequests].sort((a, b) => {
      if (b.similarCount !== a.similarCount) return b.similarCount - a.similarCount;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }

  updateLearningRequestStatus(
    actor: PublicUser,
    id: string,
    status: LearningRequestStatus,
    linkedKnowledgeId?: string,
  ): LearningRequestRecord | null {
    const req = this.data.learningRequests.find((r) => r.id === id);
    if (!req) return null;
    req.status = status;
    if (linkedKnowledgeId) req.linkedKnowledgeId = linkedKnowledgeId;
    req.updatedAt = new Date().toISOString();

    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'learning_request_updated',
      targetType: 'learning_request',
      targetId: req.id,
      targetLabel: req.question.slice(0, 80),
      details: `Nouveau statut : ${status}.`,
    });
    return req;
  }

  // --- Audit logs & Dashboard Stats ---
  listAuditLogs(limit = 150): AuditLogRecord[] {
    return this.data.auditLogs.slice(0, limit);
  }

  getDashboardStats() {
    const allKnowledge = this.data.knowledgeItems;
    const totalKnowledge = allKnowledge.length;
    const validatedKnowledge = allKnowledge.filter(
      (k) => k.lifecycleStatus === 'published',
    ).length;
    const pendingKnowledge = allKnowledge.filter(
      (k) =>
        k.lifecycleStatus === 'pending' ||
        k.lifecycleStatus === 'under_review' ||
        k.lifecycleStatus === 'approved',
    ).length;
    const draftKnowledge = allKnowledge.filter(
      (k) => k.lifecycleStatus === 'draft',
    ).length;
    const rejectedKnowledge = allKnowledge.filter(
      (k) => k.lifecycleStatus === 'rejected',
    ).length;
    const activeTeachers = this.data.users.filter((u) => u.active).length;
    const activeDomains = this.data.domains.filter((d) => d.active !== false);
    const domainsCount = activeDomains.length;
    const importedDocumentsCount = this.data.documents.length;
    const unansweredQuestionsCount = this.data.learningRequests.filter(
      (r) => r.status === 'ouverte' || r.status === 'en_cours',
    ).length;

    // Evolution series grouped by date (last active days)
    const buckets = new Map<string, { date: string; creees: number; validees: number }>();
    for (const item of allKnowledge) {
      const day = item.createdAt.slice(0, 10);
      const entry = buckets.get(day) ?? { date: day, creees: 0, validees: 0 };
      entry.creees += 1;
      if (item.lifecycleStatus === 'published') entry.validees += 1;
      buckets.set(day, entry);
    }
    const sorted = Array.from(buckets.values()).sort((a, b) => a.date.localeCompare(b.date));
    let runningTotal = 0;
    let runningValidated = 0;
    const evolution = sorted.map((b) => {
      runningTotal += b.creees;
      runningValidated += b.validees;
      return {
        date: b.date.slice(5), // MM-DD
        total: runningTotal,
        validees: runningValidated,
        ajouts: b.creees,
      };
    });

    const byDomain = activeDomains.map((d) => ({
      name: d.name,
      validees: allKnowledge.filter(
        (k) => k.domainId === d.id && k.lifecycleStatus === 'published',
      ).length,
      enAttente: allKnowledge.filter(
        (k) =>
          k.domainId === d.id &&
          (k.lifecycleStatus === 'pending' ||
            k.lifecycleStatus === 'under_review' ||
            k.lifecycleStatus === 'approved'),
      ).length,
      brouillons: allKnowledge.filter(
        (k) => k.domainId === d.id && k.lifecycleStatus === 'draft',
      ).length,
    }));

    return {
      indicators: {
        totalKnowledge,
        validatedKnowledge,
        pendingKnowledge,
        draftKnowledge,
        rejectedKnowledge,
        activeTeachers,
        domainsCount,
        importedDocumentsCount,
        unansweredQuestionsCount,
      },
      evolution,
      byDomain,
      storageNotice:
        'Stockage serveur local provisoire (server/data/2i-store.json). Cloudflare D1 et R2 ne sont pas encore connectés.',
    };
  }

  // --- Step 5: Private Student Learning, Revisions, Exercises, Quizzes & Analytics ---
  private ensureStudentCollections(): void {
    if (!Array.isArray(this.data.studentRevisions)) this.data.studentRevisions = [];
    if (!Array.isArray(this.data.studentAttempts)) this.data.studentAttempts = [];
    if (!Array.isArray(this.data.studentQuizzes)) this.data.studentQuizzes = [];
  }

  recordStudentRevision(
    actor: PublicUser,
    payload: Omit<StudentRevisionRecord, 'id' | 'studentId' | 'createdAt'>,
  ): StudentRevisionRecord {
    this.ensureStudentCollections();
    const record: StudentRevisionRecord = {
      id: genId('rev'),
      studentId: actor.id,
      ...payload,
      createdAt: new Date().toISOString(),
    };
    this.data.studentRevisions!.unshift(record);
    if (this.data.studentRevisions!.length > 2000) {
      this.data.studentRevisions = this.data.studentRevisions!.slice(0, 2000);
    }
    this.persist();
    return record;
  }

  recordStudentAttempt(
    actor: PublicUser,
    payload: Omit<StudentExerciseAttempt, 'id' | 'studentId' | 'createdAt'>,
  ): StudentExerciseAttempt {
    this.ensureStudentCollections();
    const attempt: StudentExerciseAttempt = {
      id: genId('att'),
      studentId: actor.id,
      ...payload,
      createdAt: new Date().toISOString(),
    };
    this.data.studentAttempts!.unshift(attempt);
    if (this.data.studentAttempts!.length > 5000) {
      this.data.studentAttempts = this.data.studentAttempts!.slice(0, 5000);
    }
    this.persist();
    return attempt;
  }

  createStudentQuizSession(
    actor: PublicUser,
    payload: Omit<
      StudentQuizSession,
      | 'id'
      | 'studentId'
      | 'answeredCount'
      | 'correctCount'
      | 'partialCount'
      | 'incorrectCount'
      | 'unverifiableCount'
      | 'status'
      | 'currentIndex'
      | 'attemptIds'
      | 'createdAt'
    >,
  ): StudentQuizSession {
    this.ensureStudentCollections();
    const session: StudentQuizSession = {
      id: genId('quiz'),
      studentId: actor.id,
      ...payload,
      answeredCount: 0,
      correctCount: 0,
      partialCount: 0,
      incorrectCount: 0,
      unverifiableCount: 0,
      status: 'in_progress',
      currentIndex: 0,
      attemptIds: [],
      createdAt: new Date().toISOString(),
    };
    this.data.studentQuizzes!.unshift(session);
    if (this.data.studentQuizzes!.length > 1000) {
      this.data.studentQuizzes = this.data.studentQuizzes!.slice(0, 1000);
    }
    this.persist();
    return session;
  }

  getStudentQuizSession(studentId: string, sessionId: string): StudentQuizSession | null {
    this.ensureStudentCollections();
    const session = this.data.studentQuizzes!.find((s) => s.id === sessionId);
    if (!session) return null;
    if (session.studentId !== studentId) {
      throw new Error('FORBIDDEN_NOT_OWNER');
    }
    return session;
  }

  advanceStudentQuizSession(
    actor: PublicUser,
    sessionId: string,
    attemptPayload: Omit<StudentExerciseAttempt, 'id' | 'studentId' | 'createdAt'>,
  ): { session: StudentQuizSession; attempt: StudentExerciseAttempt } | null {
    const session = this.getStudentQuizSession(actor.id, sessionId);
    if (!session) return null;
    const attempt = this.recordStudentAttempt(actor, {
      ...attemptPayload,
      mode: 'quiz',
      quizSessionId: session.id,
    });
    session.attemptIds.push(attempt.id);
    session.answeredCount += 1;
    if (attempt.verdict === 'correct') session.correctCount += 1;
    else if (attempt.verdict === 'partial') session.partialCount += 1;
    else if (attempt.verdict === 'incorrect') session.incorrectCount += 1;
    else session.unverifiableCount += 1;

    session.currentIndex = Math.min(session.totalQuestions, session.answeredCount);
    if (session.answeredCount >= session.totalQuestions) {
      session.status = 'completed';
      session.completedAt = new Date().toISOString();
    }
    this.persist();
    return { session, attempt };
  }

  getStudentDashboardStats(studentId: string) {
    this.ensureStudentCollections();
    const revisions = this.data.studentRevisions!.filter((r) => r.studentId === studentId);
    const attempts = this.data.studentAttempts!.filter((a) => a.studentId === studentId);
    const quizzes = this.data.studentQuizzes!.filter((q) => q.studentId === studentId);

    const correctCount = attempts.filter((a) => a.verdict === 'correct').length;
    const partialCount = attempts.filter((a) => a.verdict === 'partial').length;
    const incorrectCount = attempts.filter((a) => a.verdict === 'incorrect').length;
    const unverifiableCount = attempts.filter((a) => a.verdict === 'unverifiable').length;
    const evaluatedCount = correctCount + partialCount + incorrectCount;
    const successRate =
      evaluatedCount > 0
        ? Math.round(((correctCount + partialCount * 0.5) / evaluatedCount) * 100)
        : 0;

    // Chapter mastery computation from real student attempts & revisions
    const chapterMap = new Map<
      string,
      {
        chapter: string;
        domainId: string;
        domainName: string;
        total: number;
        correct: number;
        partial: number;
        incorrect: number;
        revisions: number;
      }
    >();

    for (const a of attempts) {
      const key = `${a.domainId}::${a.chapter}`;
      const entry = chapterMap.get(key) ?? {
        chapter: a.chapter,
        domainId: a.domainId,
        domainName: a.domainName,
        total: 0,
        correct: 0,
        partial: 0,
        incorrect: 0,
        revisions: 0,
      };
      if (a.verdict !== 'unverifiable') {
        entry.total += 1;
        if (a.verdict === 'correct') entry.correct += 1;
        else if (a.verdict === 'partial') entry.partial += 1;
        else if (a.verdict === 'incorrect') entry.incorrect += 1;
      }
      chapterMap.set(key, entry);
    }

    for (const r of revisions) {
      const key = `${r.domainId}::${r.chapter}`;
      const entry = chapterMap.get(key) ?? {
        chapter: r.chapter,
        domainId: r.domainId,
        domainName: r.domainName,
        total: 0,
        correct: 0,
        partial: 0,
        incorrect: 0,
        revisions: 0,
      };
      entry.revisions += 1;
      chapterMap.set(key, entry);
    }

    const chapterStats = Array.from(chapterMap.values()).map((c) => {
      const rate =
        c.total > 0 ? Math.round(((c.correct + c.partial * 0.5) / c.total) * 100) : null;
      return {
        ...c,
        successRate: rate,
      };
    });

    const masteredChapters = chapterStats
      .filter((c) => c.total >= 2 && (c.successRate ?? 0) >= 75)
      .sort((a, b) => (b.successRate ?? 0) - (a.successRate ?? 0));

    const chaptersToReview = chapterStats
      .filter((c) => c.total >= 1 && (c.successRate ?? 100) < 70)
      .sort((a, b) => (a.successRate ?? 0) - (b.successRate ?? 0));

    // Evolution over time grouped by calendar date (YYYY-MM-DD)
    const dayBuckets = new Map<
      string,
      { date: string; total: number; correct: number; partial: number; incorrect: number; revisions: number }
    >();
    for (const a of attempts) {
      const day = a.createdAt.slice(0, 10);
      const b = dayBuckets.get(day) ?? {
        date: day,
        total: 0,
        correct: 0,
        partial: 0,
        incorrect: 0,
        revisions: 0,
      };
      if (a.verdict !== 'unverifiable') {
        b.total += 1;
        if (a.verdict === 'correct') b.correct += 1;
        else if (a.verdict === 'partial') b.partial += 1;
        else if (a.verdict === 'incorrect') b.incorrect += 1;
      }
      dayBuckets.set(day, b);
    }
    for (const r of revisions) {
      const day = r.createdAt.slice(0, 10);
      const b = dayBuckets.get(day) ?? {
        date: day,
        total: 0,
        correct: 0,
        partial: 0,
        incorrect: 0,
        revisions: 0,
      };
      b.revisions += 1;
      dayBuckets.set(day, b);
    }

    const timeline = Array.from(dayBuckets.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14)
      .map((d) => ({
        date: d.date,
        label: d.date.slice(5),
        total: d.total,
        correct: d.correct,
        partial: d.partial,
        incorrect: d.incorrect,
        revisions: d.revisions,
        successRate:
          d.total > 0 ? Math.round(((d.correct + d.partial * 0.5) / d.total) * 100) : null,
      }));

    return {
      revisionsCount: revisions.length,
      exercisesCount: attempts.length,
      quizzesCount: quizzes.length,
      completedQuizzesCount: quizzes.filter((q) => q.status === 'completed').length,
      correctCount,
      partialCount,
      incorrectCount,
      unverifiableCount,
      successRate,
      masteredChapters,
      chaptersToReview,
      timeline,
    };
  }

  getStudentHistory(studentId: string) {
    this.ensureStudentCollections();
    const revisions = this.data
      .studentRevisions!.filter((r) => r.studentId === studentId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const attempts = this.data
      .studentAttempts!.filter((a) => a.studentId === studentId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const quizzes = this.data
      .studentQuizzes!.filter((q) => q.studentId === studentId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const errors = attempts.filter(
      (a) => a.verdict === 'incorrect' || a.verdict === 'partial',
    );

    return {
      revisions: revisions.slice(0, 100),
      attempts: attempts.slice(0, 150),
      errors: errors.slice(0, 100),
      quizzes: quizzes.slice(0, 50).map((q) => ({
        id: q.id,
        domainId: q.domainId,
        domainName: q.domainName,
        chapter: q.chapter,
        difficulty: q.difficulty,
        totalQuestions: q.totalQuestions,
        answeredCount: q.answeredCount,
        correctCount: q.correctCount,
        partialCount: q.partialCount,
        incorrectCount: q.incorrectCount,
        unverifiableCount: q.unverifiableCount,
        status: q.status,
        createdAt: q.createdAt,
        completedAt: q.completedAt,
      })),
    };
  }

  // --- Step 6: Exams, Question Bank & Exam Attempts Persistence ---
  private ensureExamCollections(): void {
    if (!Array.isArray(this.data.exams)) this.data.exams = [];
    if (!Array.isArray(this.data.examQuestionsBank)) this.data.examQuestionsBank = [];
    if (!Array.isArray(this.data.examAttempts)) this.data.examAttempts = [];
  }

  listExams(): ExamDefinition[] {
    this.ensureExamCollections();
    return [...this.data.exams!].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getExamById(examId: string): ExamDefinition | null {
    this.ensureExamCollections();
    return this.data.exams!.find((e) => e.id === examId) ?? null;
  }

  saveExam(exam: ExamDefinition): ExamDefinition {
    this.ensureExamCollections();
    const idx = this.data.exams!.findIndex((e) => e.id === exam.id);
    if (idx >= 0) {
      this.data.exams![idx] = exam;
    } else {
      this.data.exams!.unshift(exam);
    }
    this.persist();
    return exam;
  }

  deleteExam(examId: string): boolean {
    this.ensureExamCollections();
    const before = this.data.exams!.length;
    this.data.exams = this.data.exams!.filter((e) => e.id !== examId);
    if (this.data.exams!.length === before) return false;
    this.persist();
    return true;
  }

  listExamQuestionsBank(): ExamQuestion[] {
    this.ensureExamCollections();
    return [...this.data.examQuestionsBank!].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getBankQuestionById(questionId: string): ExamQuestion | null {
    this.ensureExamCollections();
    return this.data.examQuestionsBank!.find((q) => q.id === questionId) ?? null;
  }

  upsertBankQuestion(question: ExamQuestion): ExamQuestion {
    this.ensureExamCollections();
    const idx = this.data.examQuestionsBank!.findIndex((q) => q.id === question.id);
    if (idx >= 0) {
      this.data.examQuestionsBank![idx] = question;
    } else {
      this.data.examQuestionsBank!.unshift(question);
    }
    this.persist();
    return question;
  }

  listExamAttempts(filter?: { examId?: string; studentId?: string }): ExamAttempt[] {
    this.ensureExamCollections();
    return this.data
      .examAttempts!.filter((a) => {
        if (filter?.examId && a.examId !== filter.examId) return false;
        if (filter?.studentId && a.studentId !== filter.studentId) return false;
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getExamAttemptById(attemptId: string): ExamAttempt | null {
    this.ensureExamCollections();
    return this.data.examAttempts!.find((a) => a.id === attemptId) ?? null;
  }

  saveExamAttempt(attempt: ExamAttempt): ExamAttempt {
    this.ensureExamCollections();
    const idx = this.data.examAttempts!.findIndex((a) => a.id === attempt.id);
    if (idx >= 0) {
      this.data.examAttempts![idx] = attempt;
    } else {
      this.data.examAttempts!.unshift(attempt);
    }
    if (this.data.examAttempts!.length > 5000) {
      this.data.examAttempts = this.data.examAttempts!.slice(0, 5000);
    }
    this.persist();
    return attempt;
  }

  // --- Step 7: Classes, Groups, Memberships, Assignments, Invites, Years & Announcements ---
  private ensureClassCollections(): void {
    if (!Array.isArray(this.data.academicYears)) this.data.academicYears = [];
    if (!Array.isArray(this.data.classes)) this.data.classes = [];
    if (!Array.isArray(this.data.classGroups)) this.data.classGroups = [];
    if (!Array.isArray(this.data.classMemberships)) this.data.classMemberships = [];
    if (!Array.isArray(this.data.groupMemberships)) this.data.groupMemberships = [];
    if (!Array.isArray(this.data.classJoinRequests)) this.data.classJoinRequests = [];
    if (!Array.isArray(this.data.teacherAssignments)) this.data.teacherAssignments = [];
    if (!Array.isArray(this.data.inviteCodes)) this.data.inviteCodes = [];
    if (!Array.isArray(this.data.classAnnouncements)) this.data.classAnnouncements = [];
  }

  getUserById(userId: string): PublicUser | null {
    const u = this.data.users.find((x) => x.id === userId);
    return u ? toPublicUser(u) : null;
  }

  getUserByEmail(email: string): PublicUser | null {
    const clean = email.trim().toLowerCase();
    const u = this.data.users.find((x) => x.email === clean);
    return u ? toPublicUser(u) : null;
  }

  listStudentExerciseAttempts(studentId?: string): StudentExerciseAttempt[] {
    this.ensureStudentCollections();
    return studentId
      ? this.data.studentAttempts!.filter((a) => a.studentId === studentId)
      : [...this.data.studentAttempts!];
  }

  listStudentRevisions(studentId?: string): StudentRevisionRecord[] {
    this.ensureStudentCollections();
    return studentId
      ? this.data.studentRevisions!.filter((r) => r.studentId === studentId)
      : [...this.data.studentRevisions!];
  }

  listStudentQuizzes(studentId?: string): StudentQuizSession[] {
    this.ensureStudentCollections();
    return studentId
      ? this.data.studentQuizzes!.filter((q) => q.studentId === studentId)
      : [...this.data.studentQuizzes!];
  }

  // Academic Years
  listAcademicYears(): AcademicYearRecord[] {
    this.ensureClassCollections();
    return [...this.data.academicYears!].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  getAcademicYearById(id: string): AcademicYearRecord | null {
    this.ensureClassCollections();
    return this.data.academicYears!.find((y) => y.id === id) ?? null;
  }

  saveAcademicYear(year: AcademicYearRecord): AcademicYearRecord {
    this.ensureClassCollections();
    const idx = this.data.academicYears!.findIndex((y) => y.id === year.id);
    if (idx >= 0) this.data.academicYears![idx] = year;
    else this.data.academicYears!.unshift(year);
    this.persist();
    return year;
  }

  // Classes
  listClasses(): ClassroomRecord[] {
    this.ensureClassCollections();
    return [...this.data.classes!].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  getClassById(classId: string): ClassroomRecord | null {
    this.ensureClassCollections();
    return this.data.classes!.find((c) => c.id === classId) ?? null;
  }

  saveClass(cls: ClassroomRecord): ClassroomRecord {
    this.ensureClassCollections();
    const idx = this.data.classes!.findIndex((c) => c.id === cls.id);
    if (idx >= 0) this.data.classes![idx] = cls;
    else this.data.classes!.unshift(cls);
    this.persist();
    return cls;
  }

  // Groups
  listClassGroups(classId?: string): ClassGroupRecord[] {
    this.ensureClassCollections();
    return this.data
      .classGroups!.filter((g) => !classId || g.classId === classId)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  getClassGroupById(groupId: string): ClassGroupRecord | null {
    this.ensureClassCollections();
    return this.data.classGroups!.find((g) => g.id === groupId) ?? null;
  }

  saveClassGroup(group: ClassGroupRecord): ClassGroupRecord {
    this.ensureClassCollections();
    const idx = this.data.classGroups!.findIndex((g) => g.id === group.id);
    if (idx >= 0) this.data.classGroups![idx] = group;
    else this.data.classGroups!.unshift(group);
    this.persist();
    return group;
  }

  // Class Memberships
  listClassMemberships(filter?: {
    classId?: string;
    studentId?: string;
    activeOnly?: boolean;
  }): ClassMembershipRecord[] {
    this.ensureClassCollections();
    return this.data.classMemberships!.filter((m) => {
      if (filter?.classId && m.classId !== filter.classId) return false;
      if (filter?.studentId && m.studentId !== filter.studentId) return false;
      if (filter?.activeOnly && m.status !== 'active') return false;
      return true;
    });
  }

  saveClassMembership(membership: ClassMembershipRecord): ClassMembershipRecord {
    this.ensureClassCollections();
    const idx = this.data.classMemberships!.findIndex((m) => m.id === membership.id);
    if (idx >= 0) this.data.classMemberships![idx] = membership;
    else this.data.classMemberships!.unshift(membership);
    this.persist();
    return membership;
  }

  // Group Memberships
  listGroupMemberships(filter?: {
    classId?: string;
    groupId?: string;
    studentId?: string;
    activeOnly?: boolean;
  }): GroupMembershipRecord[] {
    this.ensureClassCollections();
    return this.data.groupMemberships!.filter((m) => {
      if (filter?.classId && m.classId !== filter.classId) return false;
      if (filter?.groupId && m.groupId !== filter.groupId) return false;
      if (filter?.studentId && m.studentId !== filter.studentId) return false;
      if (filter?.activeOnly && m.status !== 'active') return false;
      return true;
    });
  }

  saveGroupMembership(membership: GroupMembershipRecord): GroupMembershipRecord {
    this.ensureClassCollections();
    const idx = this.data.groupMemberships!.findIndex((m) => m.id === membership.id);
    if (idx >= 0) this.data.groupMemberships![idx] = membership;
    else this.data.groupMemberships!.unshift(membership);
    this.persist();
    return membership;
  }

  // Join Requests
  listClassJoinRequests(filter?: {
    classId?: string;
    studentId?: string;
    status?: ClassJoinRequestRecord['status'];
  }): ClassJoinRequestRecord[] {
    this.ensureClassCollections();
    return this.data
      .classJoinRequests!.filter((r) => {
        if (filter?.classId && r.classId !== filter.classId) return false;
        if (filter?.studentId && r.studentId !== filter.studentId) return false;
        if (filter?.status && r.status !== filter.status) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  getClassJoinRequestById(id: string): ClassJoinRequestRecord | null {
    this.ensureClassCollections();
    return this.data.classJoinRequests!.find((r) => r.id === id) ?? null;
  }

  saveClassJoinRequest(req: ClassJoinRequestRecord): ClassJoinRequestRecord {
    this.ensureClassCollections();
    const idx = this.data.classJoinRequests!.findIndex((r) => r.id === req.id);
    if (idx >= 0) this.data.classJoinRequests![idx] = req;
    else this.data.classJoinRequests!.unshift(req);
    this.persist();
    return req;
  }

  // Teacher Assignments
  listTeacherAssignments(filter?: {
    teacherId?: string;
    classId?: string;
    activeOnly?: boolean;
  }): TeacherClassAssignmentRecord[] {
    this.ensureClassCollections();
    return this.data.teacherAssignments!.filter((a) => {
      if (filter?.teacherId && a.teacherId !== filter.teacherId) return false;
      if (filter?.classId && a.classId !== filter.classId) return false;
      if (filter?.activeOnly && a.status !== 'active') return false;
      return true;
    });
  }

  getTeacherAssignmentById(id: string): TeacherClassAssignmentRecord | null {
    this.ensureClassCollections();
    return this.data.teacherAssignments!.find((a) => a.id === id) ?? null;
  }

  saveTeacherAssignment(assignment: TeacherClassAssignmentRecord): TeacherClassAssignmentRecord {
    this.ensureClassCollections();
    const idx = this.data.teacherAssignments!.findIndex((a) => a.id === assignment.id);
    if (idx >= 0) this.data.teacherAssignments![idx] = assignment;
    else this.data.teacherAssignments!.unshift(assignment);
    this.persist();
    return assignment;
  }

  deleteTeacherAssignment(id: string): boolean {
    this.ensureClassCollections();
    const before = this.data.teacherAssignments!.length;
    this.data.teacherAssignments = this.data.teacherAssignments!.filter((a) => a.id !== id);
    if (this.data.teacherAssignments!.length === before) return false;
    this.persist();
    return true;
  }

  // Invite Codes
  listInviteCodes(classId?: string): InviteCodeRecord[] {
    this.ensureClassCollections();
    return this.data
      .inviteCodes!.filter((c) => !classId || c.classId === classId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  getInviteCodeById(id: string): InviteCodeRecord | null {
    this.ensureClassCollections();
    return this.data.inviteCodes!.find((c) => c.id === id) ?? null;
  }

  getInviteCodeByCode(code: string): InviteCodeRecord | null {
    this.ensureClassCollections();
    const norm = code.trim().toUpperCase();
    return this.data.inviteCodes!.find((c) => c.code.toUpperCase() === norm) ?? null;
  }

  saveInviteCode(invite: InviteCodeRecord): InviteCodeRecord {
    this.ensureClassCollections();
    const idx = this.data.inviteCodes!.findIndex((c) => c.id === invite.id);
    if (idx >= 0) this.data.inviteCodes![idx] = invite;
    else this.data.inviteCodes!.unshift(invite);
    this.persist();
    return invite;
  }

  // Announcements
  listAnnouncements(classId?: string): ClassAnnouncementRecord[] {
    this.ensureClassCollections();
    return this.data
      .classAnnouncements!.filter((a) => !classId || a.classId === classId)
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }

  getAnnouncementById(id: string): ClassAnnouncementRecord | null {
    this.ensureClassCollections();
    return this.data.classAnnouncements!.find((a) => a.id === id) ?? null;
  }

  saveAnnouncement(ann: ClassAnnouncementRecord): ClassAnnouncementRecord {
    this.ensureClassCollections();
    const idx = this.data.classAnnouncements!.findIndex((a) => a.id === ann.id);
    if (idx >= 0) this.data.classAnnouncements![idx] = ann;
    else this.data.classAnnouncements!.unshift(ann);
    this.persist();
    return ann;
  }

  deleteAnnouncement(id: string): boolean {
    this.ensureClassCollections();
    const before = this.data.classAnnouncements!.length;
    this.data.classAnnouncements = this.data.classAnnouncements!.filter((a) => a.id !== id);
    if (this.data.classAnnouncements!.length === before) return false;
    this.persist();
    return true;
  }

  // --- Step 8: Communication & Collaboration Methods ---
  private ensureCommunicationCollections(): void {
    if (!this.data.conversations) this.data.conversations = [];
    if (!this.data.messages) this.data.messages = [];
    if (!this.data.pedagogicalQuestions) this.data.pedagogicalQuestions = [];
    if (!this.data.notifications) this.data.notifications = [];
    if (!this.data.messageReports) this.data.messageReports = [];
    if (!this.data.moderationActions) this.data.moderationActions = [];
  }

  listConversationsForUser(userId: string): ConversationRecord[] {
    this.ensureCommunicationCollections();
    return this.data.conversations!.filter((c) => c.participantIds.includes(userId));
  }

  getConversationById(id: string): ConversationRecord | null {
    this.ensureCommunicationCollections();
    return this.data.conversations!.find((c) => c.id === id) ?? null;
  }

  getOrCreatePrivateConversation(userId1: string, userId2: string): ConversationRecord {
    this.ensureCommunicationCollections();
    let conv = this.data.conversations!.find(
      (c) =>
        c.type === 'private' &&
        c.participantIds.length === 2 &&
        c.participantIds.includes(userId1) &&
        c.participantIds.includes(userId2)
    );
    if (!conv) {
      conv = {
        id: genId('conv'),
        type: 'private',
        participantIds: [userId1, userId2],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      this.data.conversations!.unshift(conv);
      this.persist();
    }
    return conv;
  }

  getOrCreateClassConversation(classId: string, memberIds: string[]): ConversationRecord {
    this.ensureCommunicationCollections();
    let conv = this.data.conversations!.find((c) => c.type === 'class' && c.classId === classId);
    if (!conv) {
      conv = {
        id: genId('conv-class'),
        type: 'class',
        classId,
        title: `Discussion de classe`,
        participantIds: memberIds,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      this.data.conversations!.unshift(conv);
      this.persist();
    } else {
      conv.participantIds = Array.from(new Set([...conv.participantIds, ...memberIds]));
    }
    return conv;
  }

  getOrCreateGroupConversation(groupId: string, memberIds: string[]): ConversationRecord {
    this.ensureCommunicationCollections();
    let conv = this.data.conversations!.find((c) => c.type === 'group' && c.groupId === groupId);
    if (!conv) {
      conv = {
        id: genId('conv-group'),
        type: 'group',
        groupId,
        title: `Groupe de travail`,
        participantIds: memberIds,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      this.data.conversations!.unshift(conv);
      this.persist();
    } else {
      conv.participantIds = Array.from(new Set([...conv.participantIds, ...memberIds]));
    }
    return conv;
  }

  listMessages(conversationId: string): MessageRecord[] {
    this.ensureCommunicationCollections();
    return this.data.messages!
      .filter((m) => m.conversationId === conversationId && !m.deleted)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  sendMessage(
    conversationId: string,
    senderId: string,
    senderName: string,
    senderRole: any,
    content: string,
    attachments?: MessageAttachment[]
  ): MessageRecord {
    this.ensureCommunicationCollections();
    const msg: MessageRecord = {
      id: genId('msg'),
      conversationId,
      senderId,
      senderName,
      senderRole,
      content,
      attachments: attachments && attachments.length > 0 ? attachments : undefined,
      readBy: { [senderId]: new Date().toISOString() },
      createdAt: new Date().toISOString(),
    };
    this.data.messages!.push(msg);

    const conv = this.getConversationById(conversationId);
    if (conv) {
      conv.updatedAt = new Date().toISOString();
      for (const pId of conv.participantIds) {
        if (pId !== senderId) {
          this.createNotification(
            pId,
            conv.type === 'class' ? 'Nouveau message de classe' : conv.type === 'group' ? 'Message de groupe' : 'Nouveau message',
            `${senderName}: ${content.slice(0, 80)}${content.length > 80 ? '...' : ''}`,
            conv.type === 'class' ? 'class_discussion' : 'message',
            conversationId
          );
        }
      }
    }

    this.persist();
    return msg;
  }

  markMessagesRead(conversationId: string, userId: string): void {
    this.ensureCommunicationCollections();
    const now = new Date().toISOString();
    for (const m of this.data.messages!) {
      if (m.conversationId === conversationId && !m.readBy[userId]) {
        m.readBy[userId] = now;
      }
    }
    this.persist();
  }

  archiveConversation(conversationId: string, userId: string): boolean {
    this.ensureCommunicationCollections();
    const conv = this.getConversationById(conversationId);
    if (!conv) return false;
    if (!conv.archivedBy) conv.archivedBy = {};
    conv.archivedBy[userId] = true;
    this.persist();
    return true;
  }

  reportMessage(messageId: string, reporterId: string, reporterName: string, reason: string): MessageReportRecord {
    this.ensureCommunicationCollections();
    const msg = this.data.messages!.find((m) => m.id === messageId);
    if (msg) {
      msg.reported = true;
      msg.reportReason = reason;
    }
    const report: MessageReportRecord = {
      id: genId('rep'),
      messageId,
      reporterId,
      reporterName,
      reason,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.data.messageReports!.unshift(report);
    this.persist();
    return report;
  }

  // Pedagogical Questions
  createPedagogicalQuestion(
    studentId: string,
    studentName: string,
    domainId: string,
    domainName: string,
    chapter: string,
    question: string,
    teacherId?: string,
    attachments?: MessageAttachment[]
  ): PedagogicalQuestionRecord {
    this.ensureCommunicationCollections();
    const q: PedagogicalQuestionRecord = {
      id: genId('pquestion'),
      studentId,
      studentName,
      teacherId,
      domainId,
      domainName,
      chapter,
      question,
      status: 'ouverte',
      attachments: attachments && attachments.length > 0 ? attachments : undefined,
      replies: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.data.pedagogicalQuestions!.unshift(q);
    if (teacherId) {
      this.createNotification(
        teacherId,
        'Nouvelle question pédagogique',
        `${studentName} a posé une question en ${domainName}`,
        'question_reply',
        q.id
      );
    }
    this.persist();
    return q;
  }

  listPedagogicalQuestions(userId: string, role: string): PedagogicalQuestionRecord[] {
    this.ensureCommunicationCollections();
    if (role === 'etudiant') {
      return this.data.pedagogicalQuestions!.filter((q) => q.studentId === userId);
    }
    if (role === 'enseignant') {
      return this.data.pedagogicalQuestions!.filter((q) => !q.teacherId || q.teacherId === userId || q.status !== 'resolue');
    }
    return this.data.pedagogicalQuestions!;
  }

  getPedagogicalQuestionById(id: string): PedagogicalQuestionRecord | null {
    this.ensureCommunicationCollections();
    return this.data.pedagogicalQuestions!.find((q) => q.id === id) ?? null;
  }

  replyPedagogicalQuestion(
    questionId: string,
    authorId: string,
    authorName: string,
    authorRole: any,
    content: string,
    attachments?: MessageAttachment[],
    setResolved?: boolean
  ): PedagogicalQuestionRecord | null {
    this.ensureCommunicationCollections();
    const q = this.getPedagogicalQuestionById(questionId);
    if (!q) return null;

    const reply: PedagogicalQuestionReply = {
      id: genId('preply'),
      authorId,
      authorName,
      authorRole,
      content,
      attachments: attachments && attachments.length > 0 ? attachments : undefined,
      createdAt: new Date().toISOString(),
    };

    q.replies.push(reply);
    q.updatedAt = new Date().toISOString();
    if (setResolved) {
      q.status = 'resolue';
    } else if (q.status === 'ouverte') {
      q.status = 'en_cours';
    }

    const targetUserId = authorRole === 'etudiant' ? q.teacherId : q.studentId;
    if (targetUserId) {
      this.createNotification(
        targetUserId,
        setResolved ? 'Question résolue' : 'Réponse à votre question',
        `${authorName} a répondu à la question (${q.domainName})`,
        'question_reply',
        q.id
      );
    }

    this.persist();
    return q;
  }

  closePedagogicalQuestion(id: string): PedagogicalQuestionRecord | null {
    this.ensureCommunicationCollections();
    const q = this.getPedagogicalQuestionById(id);
    if (!q) return null;
    q.status = 'resolue';
    q.updatedAt = new Date().toISOString();
    this.persist();
    return q;
  }

  // Notifications
  listNotifications(userId: string): NotificationRecord[] {
    this.ensureCommunicationCollections();
    return this.data.notifications!
      .filter((n) => n.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  createNotification(userId: string, title: string, message: string, type: any, referenceId?: string): NotificationRecord {
    this.ensureCommunicationCollections();
    const n: NotificationRecord = {
      id: genId('notif'),
      userId,
      title,
      message,
      type,
      referenceId,
      read: false,
      createdAt: new Date().toISOString(),
    };
    this.data.notifications!.unshift(n);
    this.persist();
    return n;
  }

  markNotificationRead(notificationId: string, userId: string): boolean {
    this.ensureCommunicationCollections();
    const n = this.data.notifications!.find((item) => item.id === notificationId && item.userId === userId);
    if (!n) return false;
    n.read = true;
    this.persist();
    return true;
  }

  markAllNotificationsRead(userId: string): void {
    this.ensureCommunicationCollections();
    for (const n of this.data.notifications!) {
      if (n.userId === userId) n.read = true;
    }
    this.persist();
  }

  // Moderation
  listMessageReports(): MessageReportRecord[] {
    this.ensureCommunicationCollections();
    return this.data.messageReports!.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  resolveReport(reportId: string, action: 'resolve' | 'dismiss', moderatorId: string, moderatorName: string): boolean {
    this.ensureCommunicationCollections();
    const rep = this.data.messageReports!.find((r) => r.id === reportId);
    if (!rep) return false;
    rep.status = action === 'resolve' ? 'resolved' : 'dismissed';

    if (action === 'resolve') {
      const msg = this.data.messages!.find((m) => m.id === rep.messageId);
      if (msg) {
        msg.deleted = true;
      }
      this.data.moderationActions!.unshift({
        id: genId('mod'),
        moderatorId,
        moderatorName,
        action: 'delete_message',
        targetId: rep.messageId,
        details: `Suppression du message signalé (Raison: ${rep.reason})`,
        createdAt: new Date().toISOString(),
      });
    }

    this.persist();
    return true;
  }

  listModerationActions(): ModerationActionRecord[] {
    this.ensureCommunicationCollections();
    return this.data.moderationActions!.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  // --- Step 9: Personal Workspace Methods ---
  private ensurePersonalWorkspaceCollections(): void {
    if (!this.data.studentNotes) this.data.studentNotes = [];
    if (!this.data.studentSheets) this.data.studentSheets = [];
    if (!this.data.studentPersonalDocs) this.data.studentPersonalDocs = [];
    if (!this.data.studentFolders) this.data.studentFolders = [];
    if (!this.data.studentFavorites) this.data.studentFavorites = [];
    if (!this.data.studentCalendarEvents) this.data.studentCalendarEvents = [];
    if (!this.data.studentTasks) this.data.studentTasks = [];
  }

  // Notes
  listStudentNotes(studentId: string): StudentNoteRecord[] {
    this.ensurePersonalWorkspaceCollections();
    return this.data.studentNotes!.filter((n) => n.studentId === studentId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  saveStudentNote(note: StudentNoteRecord): StudentNoteRecord {
    this.ensurePersonalWorkspaceCollections();
    const idx = this.data.studentNotes!.findIndex((n) => n.id === note.id && n.studentId === note.studentId);
    if (idx >= 0) this.data.studentNotes![idx] = note;
    else this.data.studentNotes!.unshift(note);
    this.persist();
    return note;
  }
  deleteStudentNote(noteId: string, studentId: string): boolean {
    this.ensurePersonalWorkspaceCollections();
    const before = this.data.studentNotes!.length;
    this.data.studentNotes = this.data.studentNotes!.filter((n) => !(n.id === noteId && n.studentId === studentId));
    if (this.data.studentNotes!.length === before) return false;
    this.persist();
    return true;
  }

  // Sheets
  listStudentSheets(studentId: string): StudentSheetRecord[] {
    this.ensurePersonalWorkspaceCollections();
    return this.data.studentSheets!.filter((s) => s.studentId === studentId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  saveStudentSheet(sheet: StudentSheetRecord): StudentSheetRecord {
    this.ensurePersonalWorkspaceCollections();
    const idx = this.data.studentSheets!.findIndex((s) => s.id === sheet.id && s.studentId === sheet.studentId);
    if (idx >= 0) this.data.studentSheets![idx] = sheet;
    else this.data.studentSheets!.unshift(sheet);
    this.persist();
    return sheet;
  }
  deleteStudentSheet(sheetId: string, studentId: string): boolean {
    this.ensurePersonalWorkspaceCollections();
    const before = this.data.studentSheets!.length;
    this.data.studentSheets = this.data.studentSheets!.filter((s) => !(s.id === sheetId && s.studentId === studentId));
    if (this.data.studentSheets!.length === before) return false;
    this.persist();
    return true;
  }

  // Personal Docs
  listStudentPersonalDocs(studentId: string): StudentPersonalDocumentRecord[] {
    this.ensurePersonalWorkspaceCollections();
    return this.data.studentPersonalDocs!.filter((d) => d.studentId === studentId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  saveStudentPersonalDoc(doc: StudentPersonalDocumentRecord): StudentPersonalDocumentRecord {
    this.ensurePersonalWorkspaceCollections();
    const idx = this.data.studentPersonalDocs!.findIndex((d) => d.id === doc.id && d.studentId === doc.studentId);
    if (idx >= 0) this.data.studentPersonalDocs![idx] = doc;
    else this.data.studentPersonalDocs!.unshift(doc);
    this.persist();
    return doc;
  }
  deleteStudentPersonalDoc(docId: string, studentId: string): boolean {
    this.ensurePersonalWorkspaceCollections();
    const before = this.data.studentPersonalDocs!.length;
    this.data.studentPersonalDocs = this.data.studentPersonalDocs!.filter((d) => !(d.id === docId && d.studentId === studentId));
    if (this.data.studentPersonalDocs!.length === before) return false;
    this.persist();
    return true;
  }

  // Folders
  listStudentFolders(studentId: string): StudentFolderRecord[] {
    this.ensurePersonalWorkspaceCollections();
    return this.data.studentFolders!.filter((f) => f.studentId === studentId);
  }
  saveStudentFolder(folder: StudentFolderRecord): StudentFolderRecord {
    this.ensurePersonalWorkspaceCollections();
    const idx = this.data.studentFolders!.findIndex((f) => f.id === folder.id && f.studentId === folder.studentId);
    if (idx >= 0) this.data.studentFolders![idx] = folder;
    else this.data.studentFolders!.unshift(folder);
    this.persist();
    return folder;
  }
  deleteStudentFolder(folderId: string, studentId: string): boolean {
    this.ensurePersonalWorkspaceCollections();
    const before = this.data.studentFolders!.length;
    this.data.studentFolders = this.data.studentFolders!.filter((f) => !(f.id === folderId && f.studentId === studentId));
    if (this.data.studentFolders!.length === before) return false;
    this.persist();
    return true;
  }

  // Favorites
  listStudentFavorites(studentId: string): StudentFavoriteRecord[] {
    this.ensurePersonalWorkspaceCollections();
    return this.data.studentFavorites!.filter((fav) => fav.studentId === studentId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  saveStudentFavorite(fav: StudentFavoriteRecord): StudentFavoriteRecord {
    this.ensurePersonalWorkspaceCollections();
    const idx = this.data.studentFavorites!.findIndex((f) => f.id === fav.id && f.studentId === fav.studentId);
    if (idx >= 0) this.data.studentFavorites![idx] = fav;
    else this.data.studentFavorites!.unshift(fav);
    this.persist();
    return fav;
  }
  deleteStudentFavorite(favId: string, studentId: string): boolean {
    this.ensurePersonalWorkspaceCollections();
    const before = this.data.studentFavorites!.length;
    this.data.studentFavorites = this.data.studentFavorites!.filter((f) => !(f.id === favId && f.studentId === studentId));
    if (this.data.studentFavorites!.length === before) return false;
    this.persist();
    return true;
  }

  // Calendar Events
  listStudentCalendarEvents(studentId: string): StudentCalendarEventRecord[] {
    this.ensurePersonalWorkspaceCollections();
    return this.data.studentCalendarEvents!.filter((ev) => ev.studentId === studentId).sort((a, b) => a.startAt.localeCompare(b.startAt));
  }
  saveStudentCalendarEvent(ev: StudentCalendarEventRecord): StudentCalendarEventRecord {
    this.ensurePersonalWorkspaceCollections();
    const idx = this.data.studentCalendarEvents!.findIndex((e) => e.id === ev.id && e.studentId === ev.studentId);
    if (idx >= 0) this.data.studentCalendarEvents![idx] = ev;
    else this.data.studentCalendarEvents!.unshift(ev);
    this.persist();
    return ev;
  }
  deleteStudentCalendarEvent(evId: string, studentId: string): boolean {
    this.ensurePersonalWorkspaceCollections();
    const before = this.data.studentCalendarEvents!.length;
    this.data.studentCalendarEvents = this.data.studentCalendarEvents!.filter((e) => !(e.id === evId && e.studentId === studentId));
    if (this.data.studentCalendarEvents!.length === before) return false;
    this.persist();
    return true;
  }

  // Tasks
  listStudentTasks(studentId: string): StudentTaskRecord[] {
    this.ensurePersonalWorkspaceCollections();
    return this.data.studentTasks!.filter((t) => t.studentId === studentId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  saveStudentTask(task: StudentTaskRecord): StudentTaskRecord {
    this.ensurePersonalWorkspaceCollections();
    const idx = this.data.studentTasks!.findIndex((t) => t.id === task.id && t.studentId === task.studentId);
    if (idx >= 0) this.data.studentTasks![idx] = task;
    else this.data.studentTasks!.unshift(task);
    this.persist();
    return task;
  }
  deleteStudentTask(taskId: string, studentId: string): boolean {
    this.ensurePersonalWorkspaceCollections();
    const before = this.data.studentTasks!.length;
    this.data.studentTasks = this.data.studentTasks!.filter((t) => !(t.id === taskId && t.studentId === studentId));
    if (this.data.studentTasks!.length === before) return false;
    this.persist();
    return true;
  }

  // --- Optional Auth: Google (Firebase verified ID token) ---
  findOrCreateFirebaseUser(input: {
    email: string;
    fullName: string;
    uid: string;
  }): { user: PublicUser; token: string; isNewUser: boolean } {
    const cleanEmail = input.email.trim().toLowerCase();
    const existing = this.data.users.find((u) => u.email === cleanEmail);
    const now = new Date().toISOString();

    if (existing) {
      if (!existing.active) {
        throw new Error('ACCOUNT_DISABLED');
      }
      let changed = false;
      if (!existing.firebaseUid) {
        existing.firebaseUid = input.uid;
        changed = true;
      }
      if (!existing.authProvider) {
        existing.authProvider = 'google';
        changed = true;
      }
      if (isAuthorizedAdminEmail(cleanEmail) && existing.role !== 'admin_principal') {
        existing.role = 'admin_principal';
        changed = true;
      }
      if (changed) {
        existing.updatedAt = now;
        this.persist();
      }
      const token = this.createSession(existing.id);
      this.addAuditLog({
        actorId: existing.id,
        actorName: existing.fullName,
        actorRole: existing.role,
        action: 'login_google',
        targetType: 'auth',
        targetId: existing.id,
        targetLabel: existing.email,
      });
      return { user: toPublicUser(existing), token, isNewUser: false };
    }

    const isAdminEmail = isAuthorizedAdminEmail(cleanEmail);
    const newUser: UserRecord = {
      id: genId(isAdminEmail ? 'usr' : 'stu'),
      email: cleanEmail,
      fullName: input.fullName.trim().slice(0, 120) || cleanEmail.split('@')[0],
      // New accounts via Google are ALWAYS students (unless strictly matching PRIMARY_ADMIN_EMAIL)
      role: isAdminEmail ? 'admin_principal' : 'etudiant',
      passwordHash: '', // Managed externally by Firebase Google Auth
      domainIds: this.data.domains.map((d) => d.id),
      active: true,
      bio: isAdminEmail
        ? 'Administrateur principal de 2i AI Student'
        : 'Compte étudiant 2i AI Student (Google)',
      authProvider: 'google',
      firebaseUid: input.uid,
      createdAt: now,
      updatedAt: now,
    };

    this.data.users.push(newUser);
    const token = this.createSession(newUser.id);
    this.addAuditLog({
      actorId: newUser.id,
      actorName: newUser.fullName,
      actorRole: newUser.role,
      action: 'student_registered_google',
      targetType: 'auth',
      targetId: newUser.id,
      targetLabel: newUser.email,
      details: 'Création de compte via Google (Firebase Auth).',
    });
    return { user: toPublicUser(newUser), token, isNewUser: true };
  }

  // --- Server-enforced Guest Daily Question Quota ---
  private ensureGuestUsageMap(): Record<string, { date: string; count: number }> {
    if (!this.data.guestUsage || typeof this.data.guestUsage !== 'object') {
      this.data.guestUsage = {};
    }
    return this.data.guestUsage;
  }

  getGuestQuota(
    guestKey: string,
    dateOverride?: string,
  ): {
    limit: number;
    used: number;
    remaining: number;
    resetDate: string;
    blocked: boolean;
  } {
    const usage = this.ensureGuestUsageMap();
    const today = dateOverride ?? getUtcDateKey();
    const record = usage[guestKey];
    const used = record && record.date === today ? Math.max(0, record.count) : 0;
    const remaining = Math.max(0, GUEST_DAILY_QUESTION_LIMIT - used);
    return {
      limit: GUEST_DAILY_QUESTION_LIMIT,
      used,
      remaining,
      resetDate: today,
      blocked: remaining <= 0,
    };
  }

  consumeGuestQuestion(
    guestKey: string,
    dateOverride?: string,
  ): {
    allowed: boolean;
    limit: number;
    used: number;
    remaining: number;
    resetDate: string;
  } {
    const usage = this.ensureGuestUsageMap();
    const today = dateOverride ?? getUtcDateKey();

    // Opportunistically prune old dates (>2 days) to keep JSON small
    const cutoff = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    for (const key of Object.keys(usage)) {
      if (usage[key].date < cutoff) {
        delete usage[key];
      }
    }

    const current = usage[guestKey];
    const currentUsed = current && current.date === today ? Math.max(0, current.count) : 0;

    if (currentUsed >= GUEST_DAILY_QUESTION_LIMIT) {
      return {
        allowed: false,
        limit: GUEST_DAILY_QUESTION_LIMIT,
        used: currentUsed,
        remaining: 0,
        resetDate: today,
      };
    }

    const nextUsed = currentUsed + 1;
    usage[guestKey] = { date: today, count: nextUsed };
    this.persist();

    return {
      allowed: true,
      limit: GUEST_DAILY_QUESTION_LIMIT,
      used: nextUsed,
      remaining: Math.max(0, GUEST_DAILY_QUESTION_LIMIT - nextUsed),
      resetDate: today,
    };
  }

  /**
   * Restores 1 guest question when a chat request fails due to a technical/upstream error
   * before delivering an answer.
   */
  refundGuestQuestion(
    guestKey: string,
    dateOverride?: string,
  ): {
    limit: number;
    used: number;
    remaining: number;
    resetDate: string;
    blocked: boolean;
  } {
    const usage = this.ensureGuestUsageMap();
    const today = dateOverride ?? getUtcDateKey();
    const current = usage[guestKey];
    const currentUsed = current && current.date === today ? Math.max(0, current.count) : 0;
    const nextUsed = Math.max(0, currentUsed - 1);
    if (current && current.date === today) {
      usage[guestKey] = { date: today, count: nextUsed };
      this.persist();
    }
    const remaining = Math.max(0, GUEST_DAILY_QUESTION_LIMIT - nextUsed);
    return {
      limit: GUEST_DAILY_QUESTION_LIMIT,
      used: nextUsed,
      remaining,
      resetDate: today,
      blocked: remaining <= 0,
    };
  }

  // --- Admin User Management & Role Promotion/Demotion ---
  listAllUsers(query?: string, roleFilter?: UserRole | 'all'): PublicUser[] {
    const q = (query ?? '').trim().toLowerCase();
    return this.data.users
      .map(toPublicUser)
      .filter((u) => {
        if (roleFilter && roleFilter !== 'all' && u.role !== roleFilter) return false;
        if (!q) return true;
        return (
          u.fullName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  getUserProfileSummary(userId: string): {
    user: PublicUser;
    stats: {
      contributionsCount: number;
      validatedCount: number;
      documentsCount: number;
      exercisesCount: number;
      examAttemptsCount: number;
      savedConversationsCount: number;
      classesCount: number;
    };
    recentAudit: AuditLogRecord[];
  } | null {
    const raw = this.data.users.find((u) => u.id === userId);
    if (!raw) return null;
    const user = toPublicUser(raw);
    const savedMap = this.data.savedConversations ?? {};
    return {
      user,
      stats: {
        contributionsCount: this.data.knowledgeItems.filter((k) => k.authorId === userId).length,
        validatedCount: this.data.knowledgeItems.filter(
          (k) => k.authorId === userId && k.status === 'valide',
        ).length,
        documentsCount: this.data.documents.filter((d) => d.authorId === userId).length,
        exercisesCount: (this.data.studentAttempts ?? []).filter((a) => a.studentId === userId).length,
        examAttemptsCount: (this.data.examAttempts ?? []).filter((a) => a.studentId === userId).length,
        savedConversationsCount: Array.isArray(savedMap[userId]) ? savedMap[userId].length : 0,
        classesCount: (this.data.classMemberships ?? []).filter(
          (m) => m.studentId === userId && m.status === 'active',
        ).length,
      },
      recentAudit: this.data.auditLogs
        .filter((l) => l.actorId === userId || l.targetId === userId)
        .slice(0, 10),
    };
  }

  changeUserRole(
    actor: PublicUser,
    userId: string,
    nextRole: 'enseignant' | 'etudiant',
    domainIds?: string[],
  ): PublicUser {
    if (!isAuthorizedAdmin(actor)) {
      throw new Error('ADMIN_ONLY');
    }
    const user = this.data.users.find((u) => u.id === userId);
    if (!user) {
      throw new Error('USER_NOT_FOUND');
    }
    if (isAuthorizedAdmin(user) || isAuthorizedAdminEmail(user.email)) {
      throw new Error('CANNOT_MODIFY_PRIMARY_ADMIN');
    }
    const previousRole = user.role;
    user.role = nextRole;
    if (Array.isArray(domainIds)) {
      user.domainIds = domainIds.filter((id) => this.data.domains.some((d) => d.id === id));
    } else if (nextRole === 'enseignant' && user.domainIds.length === 0) {
      user.domainIds = this.data.domains.map((d) => d.id);
    }
    user.updatedAt = new Date().toISOString();
    this.persist();

    this.addAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: nextRole === 'enseignant' ? 'user_role_promoted' : 'user_role_demoted',
      targetType: 'teacher',
      targetId: user.id,
      targetLabel: `${user.fullName} (${user.email})`,
      details: `Rôle modifié : ${previousRole} → ${nextRole}. Domaines : ${user.domainIds.join(', ') || 'aucun'}.`,
    });
    return toPublicUser(user);
  }

  // --- Cross-Device Saved Conversations for Authenticated Users ---
  private ensureSavedConversationsMap(): Record<string, StoredConversation[]> {
    if (!this.data.savedConversations || typeof this.data.savedConversations !== 'object') {
      this.data.savedConversations = {};
    }
    return this.data.savedConversations;
  }

  getUserConversations(userId: string): StoredConversation[] {
    const map = this.ensureSavedConversationsMap();
    const list = Array.isArray(map[userId]) ? map[userId] : [];
    return [...list].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  saveUserConversations(userId: string, incoming: StoredConversation[]): StoredConversation[] {
    const map = this.ensureSavedConversationsMap();
    const existing = Array.isArray(map[userId]) ? map[userId] : [];
    const byId = new Map<string, StoredConversation>();
    for (const c of existing) {
      byId.set(c.id, c);
    }
    for (const c of incoming) {
      const prev = byId.get(c.id);
      if (!prev || c.updatedAt >= prev.updatedAt) {
        byId.set(c.id, c);
      }
    }
    const merged = Array.from(byId.values())
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 60);
    map[userId] = merged;
    this.persist();
    return merged;
  }

  deleteUserConversation(userId: string, convId: string): boolean {
    const map = this.ensureSavedConversationsMap();
    const existing = Array.isArray(map[userId]) ? map[userId] : [];
    const filtered = existing.filter((c) => c.id !== convId);
    if (filtered.length === existing.length) return false;
    map[userId] = filtered;
    this.persist();
    return true;
  }
}


export const teacherStore = new PersistentTeacherStore();

