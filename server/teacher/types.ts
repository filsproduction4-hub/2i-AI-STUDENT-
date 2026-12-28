import type {
  DomainNode,
  IndexingStatus,
  KnowledgeItem,
  KnowledgeStatus,
  KnowledgeVariable,
  PublicationLifecycleStatus,
} from '../knowledge/types.ts';

export type UserRole = 'admin_principal' | 'enseignant' | 'etudiant';

export type WorkflowStage =
  | 'brouillon'
  | 'soumis'
  | 'en_cours'
  | 'valide'
  | 'rejete'
  | 'archive'
  | PublicationLifecycleStatus;

export interface UserRecord {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  passwordHash: string;
  domainIds: string[];
  active: boolean;
  bio?: string;
  authProvider?: 'local' | 'google';
  firebaseUid?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  domainIds: string[];
  active: boolean;
  bio?: string;
  authProvider?: 'local' | 'google';
  createdAt: string;
  updatedAt: string;
  canAccessAdminPanel?: boolean;
}

export interface GuestUsageRecord {
  date: string; // YYYY-MM-DD UTC
  count: number;
}

export interface StoredConversationMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  attachments?: Array<{
    id: string;
    name: string;
    mimeType: string;
    size: number;
  }>;
  coverage?: string;
  detectedDomain?: string | null;
  searchMode?: string;
  citations?: unknown[];
  missingAspects?: string[];
  usedAttachmentAnalysis?: boolean;
  error?: string;
  isError?: boolean;
}

export interface StoredConversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: StoredConversationMessage[];
}

export interface SessionRecord {
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

export interface ExtendedKnowledgeItem extends KnowledgeItem {
  importance?: string;
  advantages?: string[];
  disadvantages?: string[];
  lifecycleStatus: PublicationLifecycleStatus;
  workflowStage: WorkflowStage;
  rejectionReason?: string;
  authorId?: string;
  parentVersionId?: string;
  validatedBy?: string;
  validatedAt?: string;
  moderatorId?: string;
  moderatorName?: string;
  publishedAt?: string;
  indexingStatus: IndexingStatus;
  indexedAt?: string;
  indexingError?: string;
}

export interface FormulaRecord {
  id: string;
  name: string;
  domainId: string;
  definition: string;
  latex: string;
  variables: KnowledgeVariable[];
  conditions: string;
  numericExample: string;
  interpretation: string;
  authorId: string;
  authorName: string;
  status: KnowledgeStatus;
  createdAt: string;
  updatedAt: string;
}

export type DocumentFileType = 'pdf' | 'docx' | 'pptx' | 'txt' | 'xlsx';

export type DocumentCategory =
  | 'imported'
  | 'analyzing'
  | 'pending_review'
  | 'processed'
  | 'archived'
  | 'error';

export type DocumentExtractionConfidence = 'elevee' | 'moyenne' | 'faible';

export type DocumentProcessingState =
  | 'queued'
  | 'processing'
  | 'paused'
  | 'completed'
  | 'partial'
  | 'error';

export type ConceptWorkflowStatus =
  | 'draft'
  | 'pending'
  | 'published'
  | 'rejected'
  | 'archived';

export interface DocumentPageUnit {
  index: number;
  pageLabel: string;
  charCount: number;
  status: 'pending' | 'processing' | 'done' | 'error';
  attempts: number;
  conceptsCount: number;
  error?: string;
  processedAt?: string;
}

export interface DocumentChapterSection {
  id: string;
  title: string;
  pageStart?: string;
  pageEnd?: string;
  summary: string;
  tableCount: number;
  formulaCount: number;
}

export interface DocumentExtractedTable {
  id: string;
  title: string;
  page?: string;
  markdown: string;
}

export interface DocumentProcessingLog {
  id: string;
  step: string;
  status: 'ok' | 'warning' | 'error';
  message: string;
  timestamp: string;
}

export interface ProposedConcept {
  id: string;
  title: string;
  domainId?: string;
  subdomainId?: string;
  chapter: string;
  definition: string;
  detailedExplanation: string;
  formulaLatex?: string;
  formulas?: Array<{ label: string; latex: string; notes?: string }>;
  variables?: KnowledgeVariable[];
  examples?: Array<{ title: string; scenario: string; solution: string }>;
  applications?: string[];
  exercises?: Array<{ id: string; statement: string; solution: string }>;
  corrections?: string[];
  tablesMarkdown?: string[];
  sourcePage?: string;
  sourceDocumentId?: string;
  sourceDocumentName?: string;
  confidence?: DocumentExtractionConfidence;
  warnings?: string[];
  mergedFromTitles?: string[];
  convertedKnowledgeId?: string;
  convertedKnowledgeStatus?: 'draft' | 'pending' | 'published' | 'rejected' | 'archived';
  workflowStatus?: ConceptWorkflowStatus;
  rejectionReason?: string;
  moderatorId?: string;
  moderatorName?: string;
  publishedAt?: string;
  orderIndex?: number;
}

export interface ImportedDocumentRecord {
  id: string;
  filename: string;
  fileType: DocumentFileType;
  mimeType?: string;
  sizeBytes: number;
  sha256?: string;
  domainId: string;
  chapter: string;
  authorId: string;
  authorName: string;
  /** Prepared key for future Cloudflare R2 storage (null until R2 is connected) */
  r2ObjectKey: string | null;
  /** Local secure vault path key (provisional replacement for R2) */
  localVaultKey?: string | null;
  documentCategory?: DocumentCategory;
  extractionStatus: 'extrait' | 'partiel' | 'erreur';
  extractionNote?: string;
  extractionWarnings?: string[];
  pageCount?: number | null;
  pagesProcessed?: number | null;
  pagesRemaining?: number;
  processingState?: DocumentProcessingState;
  pageUnits?: DocumentPageUnit[];
  totalExtractedChars?: number;
  ocrUsed?: boolean;
  analysisMode?: 'gemini_structured' | 'extraction_only' | 'error';
  chapters?: DocumentChapterSection[];
  extractedTables?: DocumentExtractedTable[];
  processingLogs?: DocumentProcessingLog[];
  extractedTextPreview: string;
  proposedConcepts: ProposedConcept[];
  createdAt: string;
  updatedAt?: string;
}

export type LearningRequestStatus = 'ouverte' | 'en_cours' | 'traitee' | 'ignoree';

export interface LearningRequestRecord {
  id: string;
  question: string;
  normalizedQuestion: string;
  domainId: string | null;
  domainName: string | null;
  similarCount: number;
  status: LearningRequestStatus;
  linkedKnowledgeId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string | null;
  actorName: string;
  actorRole: UserRole | null;
  action: string;
  targetType:
    | 'knowledge'
    | 'formula'
    | 'document'
    | 'teacher'
    | 'domain'
    | 'learning_request'
    | 'exam'
    | 'class'
    | 'group'
    | 'academic_year'
    | 'invite_code'
    | 'announcement'
    | 'enrollment'
    | 'auth';
  targetId?: string;
  targetLabel?: string;
  details?: string;
  rejectionReason?: string;
  createdAt: string;
}

export interface TechnicalErrorLogRecord {
  id: string;
  timestamp: string;
  errorType: string;
  endpoint: string;
  httpStatus: number;
  step: string;
  message: string;
  actorType?: 'guest' | 'authenticated' | 'system';
}

// --- Step 5: Student Learning, Revision, Exercises, Quiz & History ---
export type LearningExerciseType =
  | 'qcm'
  | 'open'
  | 'application'
  | 'calculation'
  | 'case_study';

export type LearningDifficulty = 'facile' | 'moyen' | 'difficile';

export type AnswerVerdict = 'correct' | 'partial' | 'incorrect' | 'unverifiable';

export interface LearningSourceDetail {
  knowledgeId: string;
  code: string;
  title: string;
  author: string;
  moderatorName: string | null;
  publishedAt: string | null;
  version: number;
  sourceDocumentName: string | null;
  sourcePage: string | null;
  sourceReference: string;
  sourceAttribution: string | null;
  isTestData: boolean;
}

export interface GeneratedLearningQuestion {
  id: string;
  exerciseType: LearningExerciseType;
  difficulty?: LearningDifficulty;
  domainId: string;
  domainName: string;
  chapter: string;
  question: string;
  options?: string[];
  correctOptionIndex?: number;
  expectedAnswer: string;
  hint?: string;
  sourceKnowledgeIds: string[];
  sources: LearningSourceDetail[];
}

export interface StudentRevisionRecord {
  id: string;
  studentId: string;
  knowledgeId: string;
  knowledgeCode: string;
  knowledgeTitle: string;
  domainId: string;
  domainName: string;
  chapter: string;
  sources: LearningSourceDetail[];
  createdAt: string;
}

export interface StudentExerciseAttempt {
  id: string;
  studentId: string;
  mode: 'exercise' | 'quiz';
  quizSessionId?: string;
  exerciseType: LearningExerciseType;
  difficulty?: LearningDifficulty;
  domainId: string;
  domainName: string;
  chapter: string;
  question: string;
  options?: string[];
  correctOptionIndex?: number;
  studentAnswer: string;
  selectedOptionIndex?: number;
  expectedAnswer: string;
  verdict: AnswerVerdict;
  explanation: string;
  notionToReview?: {
    id: string;
    code: string;
    title: string;
    chapter: string;
  };
  sourceKnowledgeIds: string[];
  sources: LearningSourceDetail[];
  createdAt: string;
}

export interface StudentQuizSession {
  id: string;
  studentId: string;
  domainId: string;
  domainName: string;
  chapter: string;
  difficulty?: LearningDifficulty;
  difficultySupported: boolean;
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  partialCount: number;
  incorrectCount: number;
  unverifiableCount: number;
  status: 'in_progress' | 'completed';
  currentIndex: number;
  questions: GeneratedLearningQuestion[];
  attemptIds: string[];
  createdAt: string;
  completedAt?: string;
}

// --- Step 6: Exam System Types ---
export type ExamMode = 'personal' | 'official';

export type ExamQuestionType =
  | 'qcm_single'
  | 'qcm_multi'
  | 'open'
  | 'short_answer'
  | 'calculation'
  | 'case_study'
  | 'table_document';

export type ExamQuestionValidationStatus = 'draft' | 'pending' | 'published' | 'rejected';

export type ExamLifecycleStatus = 'draft' | 'scheduled' | 'published' | 'closed';

export type ExamVisibilityScope = 'public' | 'class' | 'group' | 'selected_students';

export interface ExamQuestion {
  id: string;
  order: number;
  type: ExamQuestionType;
  prompt: string;
  points: number;
  options?: string[];
  correctOptionIndex?: number;
  correctOptionIndices?: number[];
  expectedAnswer?: string;
  acceptableAnswers?: string[];
  numericExpected?: number;
  numericTolerance?: number;
  numericUnit?: string;
  requiresManualReview?: boolean;
  gradingCriteria?: string;
  tableMarkdown?: string;
  attachmentNote?: string;
  explanation: string;
  domainId: string;
  chapter: string;
  sourceKnowledgeIds: string[];
  sources: LearningSourceDetail[];
  validationStatus: ExamQuestionValidationStatus;
  rejectionReason?: string;
  authorId: string;
  authorName: string;
  validatedBy?: string;
  validatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExamDefinition {
  id: string;
  mode: ExamMode;
  title: string;
  description: string;
  instructions: string;
  domainId: string;
  domainName: string;
  chapters: string[];
  durationMinutes: number | null;
  startAt?: string;
  endAt?: string;
  maxAttempts: number;
  totalPoints: number;
  passingScorePct: number;
  accessCodeHash?: string;
  hasAccessCode: boolean;
  hideExpectedAnswersUntilClose: boolean;
  leaderboardEnabled: boolean;
  status: ExamLifecycleStatus;
  authorId: string;
  authorName: string;
  ownerStudentId?: string;
  // Step 7: Optional class/group/student targeting for official exams
  visibilityScope?: ExamVisibilityScope;
  classId?: string;
  className?: string;
  groupId?: string;
  groupName?: string;
  allowedStudentIds?: string[];
  questions: ExamQuestion[];
  createdAt: string;
  updatedAt: string;
}

export interface ExamAnswerRecord {
  questionId: string;
  selectedOptionIndex?: number;
  selectedOptionIndices?: number[];
  textAnswer?: string;
  savedAt: string;
  gradingStatus: 'unanswered' | 'auto_graded' | 'pending_manual' | 'manually_graded';
  verdict?: AnswerVerdict | 'unanswered';
  pointsEarned?: number;
  maxPoints: number;
  feedback?: string;
  manualGraderId?: string;
  manualGraderName?: string;
  manualGradedAt?: string;
}

export interface ExamChapterBreakdown {
  chapter: string;
  pointsEarned: number;
  pointsMax: number;
  percentage: number;
  status: 'mastered' | 'to_review' | 'pending_manual';
}

export interface ExamAttempt {
  id: string;
  examId: string;
  examTitle: string;
  mode: ExamMode;
  domainId: string;
  domainName: string;
  chapters: string[];
  studentId: string;
  studentName: string;
  attemptNumber: number;
  status: 'in_progress' | 'submitted' | 'timed_out' | 'pending_manual' | 'graded';
  startedAt: string;
  serverDeadlineAt: string | null;
  submittedAt?: string;
  autoSubmitted?: boolean;
  answers: Record<string, ExamAnswerRecord>;
  scoreEarned: number;
  scoreMax: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number;
  partialCount: number;
  unansweredCount: number;
  pendingManualCount: number;
  chapterBreakdown: ExamChapterBreakdown[];
  createdAt: string;
  updatedAt: string;
}

// --- Step 7: Classes, Groups, Enrollments, Invite Codes, Academic Years & Announcements ---
export type AcademicYearStatus = 'active' | 'closed';

export interface AcademicYearRecord {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: AcademicYearStatus;
  closedAt?: string;
  closedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export type ClassroomStatus = 'active' | 'archived';

export interface ClassroomRecord {
  id: string;
  name: string;
  description: string;
  studyLevel: string;
  academicYearId: string;
  domainIds: string[];
  allowJoinRequests: boolean;
  status: ClassroomStatus;
  archivedAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClassGroupRecord {
  id: string;
  classId: string;
  name: string;
  description: string;
  status: ClassroomStatus;
  archivedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type EnrollmentMethod = 'admin' | 'teacher' | 'invite_code' | 'join_request';

export interface ClassMembershipRecord {
  id: string;
  classId: string;
  studentId: string;
  enrollmentMethod: EnrollmentMethod;
  inviteCodeId?: string;
  status: 'active' | 'removed';
  joinedAt: string;
  updatedAt: string;
}

export interface GroupMembershipRecord {
  id: string;
  classId: string;
  groupId: string;
  studentId: string;
  status: 'active' | 'removed';
  joinedAt: string;
  updatedAt: string;
}

export interface ClassJoinRequestRecord {
  id: string;
  classId: string;
  groupId?: string;
  studentId: string;
  message?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TeacherClassAssignmentRecord {
  id: string;
  teacherId: string;
  classId: string;
  allGroups: boolean;
  groupIds: string[];
  domainIds: string[];
  status: 'active' | 'suspended';
  suspendedReason?: string;
  assignedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface InviteCodeUsageRecord {
  studentId: string;
  studentName: string;
  studentEmail: string;
  usedAt: string;
}

export interface InviteCodeRecord {
  id: string;
  code: string;
  classId: string;
  groupId?: string;
  createdById: string;
  createdByName: string;
  expiresAt?: string;
  maxUses?: number | null;
  usesCount: number;
  active: boolean;
  usages: InviteCodeUsageRecord[];
  createdAt: string;
  updatedAt: string;
}

export type AnnouncementCategory =
  | 'cours'
  | 'evaluation'
  | 'programme'
  | 'consigne'
  | 'rappel';

export interface ClassAnnouncementRecord {
  id: string;
  title: string;
  content: string;
  category: AnnouncementCategory;
  classId: string;
  groupIds: string[];
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  publishedAt: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TeacherStoreData {
  schemaVersion: number;
  domains: DomainNode[];
  users: UserRecord[];
  sessions: SessionRecord[];
  knowledgeItems: ExtendedKnowledgeItem[];
  formulas: FormulaRecord[];
  documents: ImportedDocumentRecord[];
  learningRequests: LearningRequestRecord[];
  auditLogs: AuditLogRecord[];
  studentRevisions?: StudentRevisionRecord[];
  studentAttempts?: StudentExerciseAttempt[];
  studentQuizzes?: StudentQuizSession[];
  exams?: ExamDefinition[];
  examQuestionsBank?: ExamQuestion[];
  examAttempts?: ExamAttempt[];
  academicYears?: AcademicYearRecord[];
  classes?: ClassroomRecord[];
  classGroups?: ClassGroupRecord[];
  classMemberships?: ClassMembershipRecord[];
  groupMemberships?: GroupMembershipRecord[];
  classJoinRequests?: ClassJoinRequestRecord[];
  teacherAssignments?: TeacherClassAssignmentRecord[];
  inviteCodes?: InviteCodeRecord[];
  classAnnouncements?: ClassAnnouncementRecord[];
  conversations?: ConversationRecord[];
  messages?: MessageRecord[];
  pedagogicalQuestions?: PedagogicalQuestionRecord[];
  notifications?: NotificationRecord[];
  messageReports?: MessageReportRecord[];
  moderationActions?: ModerationActionRecord[];
  studentNotes?: StudentNoteRecord[];
  studentSheets?: StudentSheetRecord[];
  studentPersonalDocs?: StudentPersonalDocumentRecord[];
  studentFolders?: StudentFolderRecord[];
  studentFavorites?: StudentFavoriteRecord[];
  studentCalendarEvents?: StudentCalendarEventRecord[];
  studentTasks?: StudentTaskRecord[];
  guestUsage?: Record<string, GuestUsageRecord>;
  savedConversations?: Record<string, StoredConversation[]>;
  errorLogs?: TechnicalErrorLogRecord[];
}

// --- Step 9: Personal Workspace Types ---
export interface StudentNoteRecord {
  id: string;
  studentId: string;
  title: string;
  content: string;
  domainId: string;
  domainName: string;
  chapter: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudentSheetRecord {
  id: string;
  studentId: string;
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
  createdAt: string;
  updatedAt: string;
}

export interface StudentPersonalDocumentRecord {
  id: string;
  studentId: string;
  name: string;
  fileType: string;
  sizeBytes: number;
  folderId?: string;
  urlOrKey: string;
  mimeType: string;
  createdAt: string;
}

export interface StudentFolderRecord {
  id: string;
  studentId: string;
  name: string;
  type: 'document' | 'note' | 'sheet';
  createdAt: string;
}

export interface StudentFavoriteRecord {
  id: string;
  studentId: string;
  targetType: 'course' | 'chapter' | 'notion' | 'exercise' | 'sheet';
  targetId: string;
  title: string;
  domainId: string;
  domainName: string;
  createdAt: string;
}

export interface StudentCalendarEventRecord {
  id: string;
  studentId: string;
  title: string;
  description?: string;
  eventType: 'revision' | 'homework' | 'exam' | 'study' | 'deadline';
  startAt: string;
  reminder?: boolean;
  sourceExamId?: string;
  createdAt: string;
}

export interface StudentTaskRecord {
  id: string;
  studentId: string;
  title: string;
  dueDate?: string;
  priority: 'basse' | 'moyenne' | 'haute';
  domainId?: string;
  domainName?: string;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
}


// --- Step 8: Communication and Pedagogical Collaboration Types ---
export type ConversationType = 'private' | 'class' | 'group' | 'question';

export interface MessageAttachment {
  id: string;
  name: string;
  fileType: string;
  sizeBytes: number;
  urlOrKey: string;
  mimeType: string;
}

export interface ConversationRecord {
  id: string;
  type: ConversationType;
  classId?: string;
  groupId?: string;
  title?: string;
  participantIds: string[];
  createdAt: string;
  updatedAt: string;
  archivedBy?: Record<string, boolean>;
}

export interface MessageRecord {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  content: string;
  attachments?: MessageAttachment[];
  readBy: Record<string, string>; // userId -> timestamp
  reported?: boolean;
  reportReason?: string;
  deleted?: boolean;
  createdAt: string;
}

export type PedagogicalQuestionStatus = 'ouverte' | 'en_cours' | 'resolue' | 'fermee';

export interface PedagogicalQuestionReply {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  content: string;
  attachments?: MessageAttachment[];
  createdAt: string;
}

export interface PedagogicalQuestionRecord {
  id: string;
  studentId: string;
  studentName: string;
  teacherId?: string;
  domainId: string;
  domainName: string;
  chapter: string;
  question: string;
  status: PedagogicalQuestionStatus;
  attachments?: MessageAttachment[];
  replies: PedagogicalQuestionReply[];
  createdAt: string;
  updatedAt: string;
}

export type NotificationType = 'message' | 'class_discussion' | 'question_reply' | 'announcement' | 'system' | 'moderation';

export interface NotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  referenceId?: string;
  read: boolean;
  createdAt: string;
}

export interface MessageReportRecord {
  id: string;
  messageId: string;
  reporterId: string;
  reporterName: string;
  reason: string;
  status: 'pending' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface ModerationActionRecord {
  id: string;
  moderatorId: string;
  moderatorName: string;
  action: 'delete_message' | 'block_user' | 'resolve_report' | 'warn_user';
  targetId: string;
  details: string;
  createdAt: string;
}

