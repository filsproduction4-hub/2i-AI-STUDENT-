import type {
  ExamAnswerRecord,
  ExamAttempt,
  ExamChapterBreakdown,
  ExamDefinition,
  ExamLifecycleStatus,
  ExamMode,
  ExamQuestion,
  ExamQuestionType,
  ExamQuestionValidationStatus,
  LearningSourceDetail,
} from '../teacher/types.ts';

export type {
  ExamAnswerRecord,
  ExamAttempt,
  ExamChapterBreakdown,
  ExamDefinition,
  ExamLifecycleStatus,
  ExamMode,
  ExamQuestion,
  ExamQuestionType,
  ExamQuestionValidationStatus,
};

export interface StudentSanitizedExamQuestion {
  id: string;
  order: number;
  type: ExamQuestionType;
  prompt: string;
  points: number;
  options?: string[];
  numericUnit?: string;
  tableMarkdown?: string;
  attachmentNote?: string;
  domainId: string;
  chapter: string;
  sourceKnowledgeIds: string[];
  sources: LearningSourceDetail[];
  /** Exposed only when official exam allows revealing answers (after close/release) */
  correctOptionIndex?: number;
  correctOptionIndices?: number[];
  expectedAnswer?: string;
  explanation?: string;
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
  visibilityScope?: 'public' | 'class' | 'group' | 'selected_students';
  classId?: string;
  className?: string;
  groupId?: string;
  groupName?: string;
  sources: LearningSourceDetail[];
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  displayName: string;
  scoreEarned: number;
  scoreMax: number;
  percentage: number;
  submittedAt: string;
  isCurrentStudent: boolean;
}
