export type PageId =
  | 'chat'
  | 'courses'
  | 'revisions'
  | 'exercises'
  | 'assessments'
  | 'learn_results'
  | 'learn_history'
  | 'exam_personal'
  | 'exam_official'
  | 'exam_available'
  | 'exam_results'
  | 'exam_history'
  | 'my_class'
  | 'my_groups'
  | 'my_teachers'
  | 'my_announcements'
  | 'my_progression'
  | 'settings'
  | 'about'
  | 'communication'
  | 'personal_workspace'
  | 'academic_intelligence'
  | 'teacher';

export type MessageRole = 'user' | 'assistant';

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataBase64: string;
  previewUrl?: string;
  textContent?: string;
}

export type CoverageStatus = 'complete' | 'partial' | 'absent' | 'out_of_domain' | 'ambiguous';

export type KnowledgeStatus = 'brouillon' | 'en_attente' | 'valide' | 'archive';

export interface KnowledgeCitation {
  id: string;
  code: string;
  title: string;
  domainId: string;
  domainName: string;
  subdomainName: string;
  chapter: string;
  sourceReference: string;
  sourceTitle: string;
  version: number;
  status: KnowledgeStatus;
  lifecycleStatus?: PublicationLifecycleStatus;
  isTestData: boolean;
  relevanceScore: number;
  matchedReasons: string[];
  author?: string;
  moderatorId?: string;
  moderatorName?: string;
  publishedAt?: string;
  sourceDocumentId?: string;
  sourceDocumentName?: string;
  sourcePage?: string;
  sourceAttribution?: string;
}

export interface KnowledgeSubdomainSummary {
  id: string;
  domainId: string;
  name: string;
  description: string;
  order: number;
  validatedCount: number;
}

export interface DomainChapterNode {
  id: string;
  domainId: string;
  name: string;
  order: number;
}

export interface KnowledgeDomainSummary {
  id: string;
  code: string;
  name: string;
  description: string;
  order: number;
  active?: boolean;
  validatedCount: number;
  testDataCount: number;
  subdomains: KnowledgeSubdomainSummary[];
  chapters?: DomainChapterNode[];
}

export interface KnowledgeItemSummary {
  id: string;
  code: string;
  type: string;
  title: string;
  domainId: string;
  domainName: string;
  subdomainId: string;
  subdomainName: string;
  chapter: string;
  definition: string;
  status: KnowledgeStatus;
  version: number;
  isTestData: boolean;
  updatedAt: string;
  formulaCount: number;
  exerciseCount: number;
  sourceReference: string;
}

export interface KnowledgeItemDetail {
  id: string;
  code: string;
  type: string;
  title: string;
  domainId: string;
  domainName: string;
  subdomainId: string;
  subdomainName: string;
  chapter: string;
  definition: string;
  detailedExplanation: string;
  formulas: Array<{ label: string; latex: string; notes?: string }>;
  variables: Array<{ symbol: string; meaning: string; unit?: string }>;
  practicalExamples: Array<{ title: string; scenario: string; solution: string }>;
  applications: string[];
  exercises: Array<{ id: string; statement: string; solution: string }>;
  corrections: string[];
  sources: Array<{ id: string; title: string; reference: string; kind: string; url?: string }>;
  author: string;
  createdAt: string;
  updatedAt: string;
  status: KnowledgeStatus;
  version: number;
  isTestData: boolean;
  synonyms: string[];
  missingCoverageTopics?: string[];
}

export interface KnowledgeSystemStatus {
  storageBackend: string;
  vectorBackend: string;
  documentBackend: string;
  cloudflareConnected: boolean;
  searchMode: 'hybrid_lexical_graph' | 'hybrid_vector_lexical';
  countsByStatus: Record<KnowledgeStatus, number>;
  testDataCount: number;
  domainsCount: number;
  subdomainsCount: number;
  notice: string;
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: number;
  attachments?: Array<{
    id: string;
    name: string;
    mimeType: string;
    size: number;
    previewUrl?: string;
  }>;
  coverage?: CoverageStatus;
  detectedDomain?: string | null;
  searchMode?: 'hybrid_lexical_graph' | 'hybrid_vector_lexical';
  citations?: KnowledgeCitation[];
  missingAspects?: string[];
  usedAttachmentAnalysis?: boolean;
  error?: string;
  isError?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export type FontScale = 'normal' | 'comfort' | 'large';

export interface UserSettings {
  customLogoDataUrl: string | null;
  fontScale: FontScale;
}

export interface ChatQuotaStatus {
  authenticated: boolean;
  unlimited: boolean;
  limit: number | null;
  used: number;
  remaining: number | null;
  resetDate: string;
  blocked: boolean;
}

export type AiStreamEvent =
  | {
      type: 'meta';
      coverage?: CoverageStatus;
      detectedDomain?: string | null;
      searchMode?: 'hybrid_lexical_graph' | 'hybrid_vector_lexical';
      citations?: KnowledgeCitation[];
      missingAspects?: string[];
      usedAttachmentAnalysis?: boolean;
    }
  | ({ type: 'quota' } & ChatQuotaStatus)
  | { type: 'delta'; text: string }
  | { type: 'done' }
  | { type: 'error'; code?: string; message: string; quota?: ChatQuotaStatus };

export interface SendMessageParams {
  message: string;
  history: Array<{ role: MessageRole; content: string }>;
  attachments: Attachment[];
  signal?: AbortSignal;
}

export interface AiProvider {
  readonly id: string;
  streamMessage(
    params: SendMessageParams,
    onEvent: (event: AiStreamEvent) => void,
  ): Promise<void>;
}

// --- Step 3: Teacher Portal Types ---
export type TeacherRole = 'admin_principal' | 'enseignant' | 'etudiant';

export type PublicationLifecycleStatus =
  | 'draft'
  | 'pending'
  | 'under_review'
  | 'approved'
  | 'published'
  | 'rejected'
  | 'archived';

export type IndexingStatus = 'indexed' | 'not_indexed' | 'error';

export type WorkflowStage =
  | 'brouillon'
  | 'soumis'
  | 'en_cours'
  | 'valide'
  | 'rejete'
  | 'archive'
  | PublicationLifecycleStatus;

export interface TeacherUser {
  id: string;
  email: string;
  fullName: string;
  role: TeacherRole;
  domainIds: string[];
  active: boolean;
  bio?: string;
  createdAt: string;
  updatedAt: string;
  contributionsCount?: number;
  validatedCount?: number;
  documentsCount?: number;
  authProvider?: 'local' | 'google';
  canAccessAdminPanel?: boolean;
}

export interface AdminUserProfile {
  user: TeacherUser;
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
}

export interface AuthStatus {
  hasAdmin: boolean;
  envAdminConfigured: boolean;
  bootstrapAllowed: boolean;
  storageNotice: string;
}

export interface TeacherDashboardStats {
  indicators: {
    totalKnowledge: number;
    validatedKnowledge: number;
    pendingKnowledge: number;
    draftKnowledge: number;
    rejectedKnowledge: number;
    activeTeachers: number;
    domainsCount: number;
    importedDocumentsCount: number;
    unansweredQuestionsCount: number;
  };
  evolution: Array<{ date: string; total: number; validees: number; ajouts: number }>;
  byDomain: Array<{ name: string; validees: number; enAttente: number; brouillons: number }>;
  storageNotice: string;
}

export interface TeacherDomainSub {
  id: string;
  domainId: string;
  name: string;
  description: string;
  order: number;
}

export interface TeacherDomain {
  id: string;
  code: string;
  name: string;
  description: string;
  order: number;
  active?: boolean;
  subdomains: TeacherDomainSub[];
  chapters?: DomainChapterNode[];
}

export interface TeacherFormulaField {
  label: string;
  latex: string;
  notes?: string;
}

export interface TeacherVariableField {
  symbol: string;
  meaning: string;
  unit?: string;
}

export interface TeacherExampleField {
  title: string;
  scenario: string;
  solution: string;
}

export interface TeacherExerciseField {
  id: string;
  statement: string;
  solution: string;
}

export interface TeacherSourceField {
  id: string;
  title: string;
  reference: string;
  kind: 'manuel' | 'cours' | 'reglementation' | 'note_pedagogique' | 'test_fictif';
  url?: string;
}

export interface TeacherKnowledgeItem {
  id: string;
  code: string;
  type: 'concept' | 'methode' | 'formule' | 'reglementation' | 'cas_pratique';
  title: string;
  domainId: string;
  domainName?: string;
  subdomainId: string;
  subdomainName?: string;
  chapter: string;
  definition: string;
  detailedExplanation: string;
  importance?: string;
  formulas: TeacherFormulaField[];
  variables: TeacherVariableField[];
  practicalExamples: TeacherExampleField[];
  applications: string[];
  advantages?: string[];
  disadvantages?: string[];
  exercises: TeacherExerciseField[];
  corrections: string[];
  sources: TeacherSourceField[];
  synonyms: string[];
  technicalTerms: string[];
  author: string;
  authorId?: string;
  createdAt: string;
  updatedAt: string;
  status: KnowledgeStatus;
  lifecycleStatus?: PublicationLifecycleStatus;
  workflowStage: WorkflowStage;
  rejectionReason?: string;
  version: number;
  parentVersionId?: string;
  validatedBy?: string;
  validatedAt?: string;
  moderatorId?: string;
  moderatorName?: string;
  publishedAt?: string;
  indexingStatus?: IndexingStatus;
  indexedAt?: string;
  indexingError?: string;
  sourceDocumentId?: string;
  sourceDocumentName?: string;
  sourcePage?: string;
  isTestData: boolean;
}

export interface TeacherFormulaRecord {
  id: string;
  name: string;
  domainId: string;
  domainName?: string;
  definition: string;
  latex: string;
  variables: TeacherVariableField[];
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

export interface DocumentDashboardStats {
  importedDocuments: number;
  analyzingDocuments: number;
  completedDocuments: number;
  extractedConcepts: number;
  pendingConcepts: number;
  publishedConcepts: number;
  rejectedConcepts: number;
  unprocessedPages: number;
  errorCount: number;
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
  formulas?: TeacherFormulaField[];
  variables?: TeacherVariableField[];
  examples?: TeacherExampleField[];
  applications?: string[];
  exercises?: TeacherExerciseField[];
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
  domainName?: string;
  chapter: string;
  authorId: string;
  authorName: string;
  r2ObjectKey: string | null;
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
  actorRole: TeacherRole | null;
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
    | 'enrollment'
    | 'academic_year'
    | 'announcement'
    | 'invite_code'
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

export interface KnowledgeDraftPrefill {
  title?: string;
  domainId?: string;
  chapter?: string;
  definition?: string;
  detailedExplanation?: string;
  formulaLatex?: string;
  learningRequestId?: string;
  sourceDocId?: string;
  sourceConceptId?: string;
  editingItem?: TeacherKnowledgeItem;
}

export interface BrainDiagnosticsItem {
  id: string;
  code: string;
  title: string;
  domainId: string;
  version: number;
  lifecycleStatus: PublicationLifecycleStatus;
  author: string;
  moderatorName: string | null;
  publishedAt: string | null;
  indexingStatus: IndexingStatus;
  indexedAt: string | null;
  indexingError: string | null;
}

export interface BrainDiagnosticsStatus {
  totalKnowledge: number;
  publishedCount: number;
  indexedCount: number;
  nonIndexedCount: number;
  lastPublicationAt: string | null;
  lastSyncAt: string | null;
  engineStatus: 'operational' | 'degraded';
  searchMode: string;
  queryCacheVersion: number;
  storageBackend: string;
  cloudflareConnected: boolean;
  errors: Array<{
    itemId: string;
    code: string;
    title: string;
    message: string;
    occurredAt: string;
  }>;
  publishedItems: BrainDiagnosticsItem[];
}

export interface BrainSearchTestResult {
  query: string;
  questionCategory: 'in_domain' | 'out_of_domain' | 'ambiguous';
  detectedDomainId: string | null;
  detectedDomainName: string | null;
  coverage: CoverageStatus;
  searchMode: string;
  accessibleToChat: boolean;
  matches: Array<{
    id: string;
    code: string;
    title: string;
    score: number;
    lexicalScore: number;
    synonymScore: number;
    phraseScore: number;
    matchedTerms: string[];
    matchedReasons: string[];
  }>;
  citations: KnowledgeCitation[];
  missingAspects: string[];
}

// --- Step 5: Learning, Revision, Exercises, Interrogation, Results & History ---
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

export interface LearningCatalogItem {
  id: string;
  code: string;
  title: string;
  type: string;
  subdomainId: string;
  definition: string;
  detailedExplanation: string;
  formulas: TeacherFormulaField[];
  variables: TeacherVariableField[];
  practicalExamples: TeacherExampleField[];
  applications: string[];
  exercises: TeacherExerciseField[];
  corrections: string[];
  source: LearningSourceDetail;
}

export interface LearningCatalogChapter {
  chapter: string;
  domainId: string;
  domainName: string;
  itemsCount: number;
  hasFormulas: boolean;
  hasExamples: boolean;
  hasExercises: boolean;
  hasCalculationMaterial: boolean;
  supportsDifficulty: boolean;
  items: LearningCatalogItem[];
}

export interface LearningCatalogDomain {
  id: string;
  code: string;
  name: string;
  description: string;
  publishedCount: number;
  chapters: LearningCatalogChapter[];
}

export interface LearningCatalogResponse {
  domains: LearningCatalogDomain[];
  totalPublishedItems: number;
}

export interface LearningQuestion {
  id: string;
  exerciseType: LearningExerciseType;
  difficulty?: LearningDifficulty;
  domainId: string;
  domainName: string;
  chapter: string;
  question: string;
  options?: string[];
  hint?: string;
  sourceKnowledgeIds: string[];
  sources: LearningSourceDetail[];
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

export interface StudentQuizSessionState {
  id: string;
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
  currentQuestion: LearningQuestion | null;
  createdAt: string;
  completedAt?: string;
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

export interface LearningChapterStat {
  chapter: string;
  domainId: string;
  domainName: string;
  total: number;
  correct: number;
  partial: number;
  incorrect: number;
  revisions: number;
  successRate: number | null;
}

export interface LearningDashboardStats {
  revisionsCount: number;
  exercisesCount: number;
  quizzesCount: number;
  completedQuizzesCount: number;
  correctCount: number;
  partialCount: number;
  incorrectCount: number;
  unverifiableCount: number;
  successRate: number;
  masteredChapters: LearningChapterStat[];
  chaptersToReview: LearningChapterStat[];
  timeline: Array<{
    date: string;
    label: string;
    total: number;
    correct: number;
    partial: number;
    incorrect: number;
    revisions: number;
    successRate: number | null;
  }>;
}

export interface StudentHistoryData {
  revisions: StudentRevisionRecord[];
  attempts: StudentExerciseAttempt[];
  errors: StudentExerciseAttempt[];
  quizzes: Array<{
    id: string;
    domainId: string;
    domainName: string;
    chapter: string;
    difficulty?: LearningDifficulty;
    totalQuestions: number;
    answeredCount: number;
    correctCount: number;
    partialCount: number;
    incorrectCount: number;
    unverifiableCount: number;
    status: 'in_progress' | 'completed';
    createdAt: string;
    completedAt?: string;
  }>;
}

// --- Step 6: Exam System Frontend Types ---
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
  explanation?: string;
  domainId: string;
  chapter: string;
  sourceKnowledgeIds: string[];
  sources: LearningSourceDetail[];
  validationStatus?: ExamQuestionValidationStatus;
  rejectionReason?: string;
  authorId?: string;
  authorName?: string;
  validatedBy?: string;
  validatedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface StudentExamSummary {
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
  hasAccessCode: boolean;
  hideExpectedAnswersUntilClose: boolean;
  leaderboardEnabled: boolean;
  status: ExamLifecycleStatus;
  effectiveStatus: 'upcoming' | 'open' | 'closed' | 'draft';
  questionCount: number;
  questionTypes: ExamQuestionType[];
  authorName: string;
  myAttemptsCount: number;
  myInProgressAttemptId: string | null;
  myLastAttemptId: string | null;
  myBestPercentage: number | null;
  canStart: boolean;
  availabilityReason?: string;
  visibilityScope?: ExamVisibilityScope;
  classId?: string;
  className?: string;
  groupId?: string;
  groupName?: string;
  sources: LearningSourceDetail[];
  createdAt: string;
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

export interface ExamAttemptRecord {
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

export interface SanitizedExamAttemptResponse {
  recovered?: boolean;
  timedOut?: boolean;
  attempt: ExamAttemptRecord;
  exam: {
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
    hideExpectedAnswersUntilClose: boolean;
    leaderboardEnabled: boolean;
    effectiveStatus: 'upcoming' | 'open' | 'closed' | 'draft';
  };
  questions: ExamQuestion[];
  answersHiddenUntilClose: boolean;
  exposeExpectedAnswers: boolean;
  serverNow: string;
  remainingSeconds: number | null;
}

export interface ExamLeaderboardEntry {
  rank: number;
  displayName: string;
  scoreEarned: number;
  scoreMax: number;
  percentage: number;
  submittedAt: string;
  isCurrentStudent: boolean;
}

export interface StudentExamResultsResponse {
  stats: {
    totalCompleted: number;
    personalCount: number;
    officialCount: number;
    pendingManualCount: number;
    averagePercentage: number;
    bestPercentage: number;
  };
  masteredChapters: ExamChapterBreakdown[];
  chaptersToReview: ExamChapterBreakdown[];
  results: SanitizedExamAttemptResponse[];
}

export interface StudentExamHistoryEntry {
  attemptId: string;
  examId: string;
  examTitle: string;
  mode: ExamMode;
  domainId: string;
  domainName: string;
  chapters: string[];
  attemptNumber: number;
  status: ExamAttemptRecord['status'];
  startedAt: string;
  submittedAt?: string;
  autoSubmitted: boolean;
  scoreEarned: number;
  scoreMax: number;
  percentage: number;
  pendingManualCount: number;
  exposeExpectedAnswers: boolean;
}

export interface TeacherExamRecord {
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
  hasAccessCode: boolean;
  hideExpectedAnswersUntilClose: boolean;
  leaderboardEnabled: boolean;
  status: ExamLifecycleStatus;
  effectiveStatus: 'upcoming' | 'open' | 'closed' | 'draft';
  authorId: string;
  authorName: string;
  visibilityScope?: ExamVisibilityScope;
  classId?: string;
  className?: string;
  groupId?: string;
  groupName?: string;
  allowedStudentIds?: string[];
  questions: ExamQuestion[];
  participantsCount?: number;
  submissionsCount?: number;
  pendingManualCopies?: number;
  averagePercentage?: number;
  createdAt: string;
  updatedAt: string;
}

export interface TeacherExamSubmissionStats {
  participantsCount: number;
  submissionsCount: number;
  inProgressCount: number;
  pendingManualCount: number;
  averagePercentage: number;
  minPercentage: number;
  maxPercentage: number;
  passedCount: number;
  passRate: number;
}

// --- Step 7: Classes, Groups, Enrollments, Announcements & Analytics Types ---
export type ExamVisibilityScope = 'public' | 'class' | 'group' | 'selected_students';
export type ClassStatus = 'active' | 'archived';
export type AcademicYearStatus = 'active' | 'closed';
export type EnrollmentMethod = 'admin' | 'invite_code' | 'join_request';
export type AnnouncementCategory = 'cours' | 'evaluation' | 'programme' | 'consigne' | 'rappel';

export interface AcademicYearRecord {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: AcademicYearStatus;
  closedAt?: string;
  closedBy?: string;
  classesCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ClassroomRecord {
  id: string;
  name: string;
  description: string;
  studyLevel: string;
  academicYearId: string;
  domainIds: string[];
  allowJoinRequests: boolean;
  status: ClassStatus;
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
  status: ClassStatus;
  archivedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClassJoinRequestRecord {
  id: string;
  classId: string;
  className?: string;
  groupId?: string;
  studentId: string;
  studentName?: string;
  studentEmail?: string;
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
  usages: Array<{
    studentId: string;
    studentName: string;
    studentEmail: string;
    usedAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface ClassAnnouncementRecord {
  id: string;
  title: string;
  content: string;
  category: AnnouncementCategory;
  classId: string;
  className?: string;
  groupIds: string[];
  authorId: string;
  authorName: string;
  authorRole: TeacherRole;
  publishedAt: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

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

export interface StudentMyClassItem {
  membershipId: string;
  enrollmentMethod: EnrollmentMethod;
  joinedAt: string;
  id: string;
  name: string;
  description: string;
  studyLevel: string;
  status: ClassStatus;
  academicYear: {
    id: string;
    name: string;
    status: AcademicYearStatus;
    startDate: string;
    endDate: string;
  } | null;
  domains: Array<{ id: string; code: string; name: string; description: string }>;
  groups: Array<{ id: string; name: string; description: string; status: ClassStatus }>;
  teachers: Array<{
    teacherId: string;
    fullName: string;
    bio?: string;
    domainNames: string[];
    groupNames: string[];
  }>;
  progress: {
    revisionsCount: number;
    exercisesCount: number;
    examAttemptsCount: number;
    averageScorePct: number | null;
    progressionPct: number;
    lastActivityAt: string | null;
  };
}

export interface StudentMyClassPayload {
  classes: StudentMyClassItem[];
  announcements: ClassAnnouncementRecord[];
  scheduledExams: Array<{
    id: string;
    title: string;
    domainName: string;
    className?: string;
    groupName?: string;
    visibilityScope: ExamVisibilityScope;
    effectiveStatus: 'upcoming' | 'open' | 'closed' | 'draft';
    startAt?: string;
    endAt?: string;
    durationMinutes: number | null;
    questionCount: number;
    totalPoints: number;
  }>;
  suggestedExercises: Array<{
    knowledgeId: string;
    code: string;
    title: string;
    domainId: string;
    domainName: string;
    chapter: string;
    exercisesCount: number;
  }>;
  recentExamResults: Array<{
    attemptId: string;
    examId: string;
    examTitle: string;
    mode: ExamMode;
    domainName: string;
    scoreEarned: number;
    scoreMax: number;
    percentage: number;
    status: string;
    submittedAt: string;
  }>;
  learningStats: LearningDashboardStats;
  joinRequests: ClassJoinRequestRecord[];
}

export interface OpenClassSummary {
  id: string;
  name: string;
  description: string;
  studyLevel: string;
  academicYearName: string;
  domainNames: string[];
  alreadyEnrolled: boolean;
  pendingRequest: boolean;
}

export interface TeacherClassSummary extends ClassroomRecord {
  academicYearName: string;
  academicYearStatus: AcademicYearStatus;
  domainNames: string[];
  groupsCount: number;
  groups: ClassGroupRecord[];
  studentsCount: number;
  pendingRequestsCount: number;
  assignmentScope: {
    allGroups: boolean;
    groupIds: string[];
    domainIds: string[];
  } | null;
}

export interface TeacherClassDetailPayload {
  classroom: ClassroomRecord & {
    academicYearName: string;
    academicYearStatus: AcademicYearStatus;
    domainNames: string[];
  };
  groups: ClassGroupRecord[];
  students: StudentInClassSummary[];
  analytics: CollectiveAnalytics;
  groupAnalytics: CollectiveAnalytics[];
  joinRequests: ClassJoinRequestRecord[];
  inviteCodes: InviteCodeRecord[];
  announcements: ClassAnnouncementRecord[];
  exams: TeacherExamRecord[];
}

export interface AdminClassSummary extends ClassroomRecord {
  academicYearName: string;
  academicYearStatus: AcademicYearStatus;
  domainNames: string[];
  groups: ClassGroupRecord[];
  studentsCount: number;
  teachers: Array<{
    assignmentId: string;
    teacherId: string;
    fullName: string;
    status: 'active' | 'suspended';
  }>;
}

export interface AdminAssignmentSummary extends TeacherClassAssignmentRecord {
  teacherName: string;
  teacherEmail: string;
  className: string;
  groupNames: string[];
  domainNames: string[];
}

export interface AdminStudentSummary extends TeacherUser {
  classIds: string[];
}

export interface PedagogicalOverviewResponse {
  totals: {
    academicYearsCount: number;
    activeAcademicYearsCount: number;
    classesCount: number;
    activeClassesCount: number;
    archivedClassesCount: number;
    groupsCount: number;
    studentsCount: number;
    teachersCount: number;
    officialExamsCount: number;
    completedExamAttemptsCount: number;
    generalExamAveragePct: number | null;
  };
  classSummaries: CollectiveAnalytics[];
}

// --- Step 8: Communication and Collaboration Types ---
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
  senderRole: TeacherRole;
  content: string;
  attachments?: MessageAttachment[];
  readBy: Record<string, string>;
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
  authorRole: TeacherRole;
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

// --- Step 10: Academic Intelligence and Performance Analysis Types ---
export type MasteryLevel =
  | 'non_evalue'
  | 'a_decouvrir'
  | 'en_cours'
  | 'a_renforcer'
  | 'bien_maitrise';

export interface ChapterIntelligence {
  domainId: string;
  domainName: string;
  chapter: string;
  evaluationsCount: number;
  correctCount: number;
  partialCount: number;
  incorrectCount: number;
  averageScorePct: number | null;
  masteryLevel: MasteryLevel;
  masteryIndex: number;
  trend: 'progression' | 'stable' | 'regress' | 'donnees_insuffisantes';
  notionsSummary: Array<{
    title: string;
    evaluationsCount: number;
    correctCount: number;
    status: MasteryLevel;
  }>;
}

export interface DomainIntelligence {
  domainId: string;
  domainName: string;
  evaluationsCount: number;
  correctCount: number;
  incorrectCount: number;
  averageScorePct: number | null;
  masteryLevel: MasteryLevel;
  masteryIndex: number;
  chapters: ChapterIntelligence[];
}

export interface StudentErrorItem {
  id: string;
  sourceType: 'exercise' | 'exam';
  domainId: string;
  domainName: string;
  chapter: string;
  question: string;
  studentAnswer: string;
  expectedAnswer: string;
  explanation: string;
  failedAt: string;
  sourceKnowledgeId?: string;
  sourceReference?: string;
  options?: string[];
}

export interface PedagogicalRecommendation {
  id: string;
  type: 'chapter_revision' | 'notion_review' | 'exercise_practice' | 'practice_exam';
  priority: 'haute' | 'moyenne' | 'basse';
  title: string;
  domainId: string;
  domainName: string;
  chapter: string;
  rationale: string;
  actionTarget: { page: string; param?: string };
  sourceAttribution?: string;
  sourceKnowledgeId?: string;
}

export interface PersonalProgressStep {
  day: number;
  label: string;
  objective: string;
  chapter: string;
  type: 'revision' | 'application' | 'quiz' | 'correction' | 'evaluation';
  completed: boolean;
  linkedKnowledgeId?: string;
}

export interface PedagogicalAlert {
  id: string;
  severity: 'info' | 'warning' | 'success';
  title: string;
  message: string;
  date: string;
}

export interface PredictiveTrend {
  trendDirection: 'hausse' | 'stable' | 'baisse' | 'indeterminee';
  projectedNextScorePct: number | null;
  confidenceScorePct: number;
  dataPointsCount: number;
  disclaimer: string;
}

export interface StudentAcademicIntelligence {
  studentId: string;
  studentName: string;
  kpis: {
    totalExercises: number;
    totalExams: number;
    averageScorePct: number | null;
    successRatePct: number | null;
    chaptersStudiedCount: number;
    notionsMasteredCount: number;
    weeklyTrend: Array<{ weekLabel: string; evaluationsCount: number; averageScorePct: number | null }>;
    estimatedTimeMinutes: number | null;
  };
  domains: DomainIntelligence[];
  difficulties: {
    weakChapters: ChapterIntelligence[];
    problematicExerciseTypes: Array<{ type: string; count: number; errorRatePct: number }>;
    recurrentErrorThemes: string[];
    decliningDomains: string[];
    insufficientDataNote?: string;
  };
  recommendations: PedagogicalRecommendation[];
  errorsToCorrect: StudentErrorItem[];
  progressPlan: PersonalProgressStep[];
  alerts: PedagogicalAlert[];
  predictiveTrend: PredictiveTrend;
  masteryFormulaDescription: string;
}

export interface CollectiveReportData {
  classId: string;
  className: string;
  studyLevel: string;
  academicYearName: string;
  totalStudents: number;
  activeStudents: number;
  averageScorePct: number | null;
  passRatePct: number | null;
  scoreDistribution: {
    under50Pct: number;
    from50to75Pct: number;
    above75Pct: number;
  };
  topMasteredChapters: Array<{ domainName: string; chapter: string; averageScorePct: number }>;
  chaptersToReinforce: Array<{ domainName: string; chapter: string; averageScorePct: number }>;
  weeklyEvolution: Array<{ weekLabel: string; averageScorePct: number | null }>;
  studentRosterSummary: Array<{
    studentId: string;
    studentName: string;
    evaluationsCount: number;
    averageScorePct: number | null;
    masteryStatus: string;
  }>;
}





