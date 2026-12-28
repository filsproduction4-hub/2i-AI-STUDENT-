import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BarChart3,
  ClipboardList,
  History,
  PenTool,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { subscribeCatalogUpdated } from '../../services/domainSync';
import { examClient } from '../../services/examClient';
import { learningClient } from '../../services/learningClient';
import type {
  LearningCatalogResponse,
  PageId,
  SanitizedExamAttemptResponse,
  StudentExamSummary,
  TeacherUser,
} from '../../types';
import { StudentAuthBanner } from '../learn/StudentAuthBanner';
import { AvailableExamsView } from './AvailableExamsView';
import { ExamAttemptDetailView } from './ExamAttemptDetailView';
import { ExamHistoryView } from './ExamHistoryView';
import { ExamResultsView } from './ExamResultsView';
import { ExamRunnerView } from './ExamRunnerView';
import { OfficialExamsView } from './OfficialExamsView';
import { PersonalExamsView } from './PersonalExamsView';

export type ExamTabId =
  | 'exam_personal'
  | 'exam_official'
  | 'exam_available'
  | 'exam_results'
  | 'exam_history';

interface ExamsHubViewProps {
  activeTab: ExamTabId;
  onSelectTab: (tab: PageId) => void;
  onBackToChat: () => void;
}

const EXAM_TABS: Array<{ id: ExamTabId; label: string; icon: typeof Award }> = [
  { id: 'exam_personal', label: 'Examens personnels', icon: PenTool },
  { id: 'exam_official', label: 'Examens officiels', icon: ShieldCheck },
  { id: 'exam_available', label: 'Examens disponibles', icon: ClipboardList },
  { id: 'exam_results', label: 'Mes résultats', icon: BarChart3 },
  { id: 'exam_history', label: 'Mon historique', icon: History },
];

export function ExamsHubView({ activeTab, onSelectTab, onBackToChat }: ExamsHubViewProps) {
  const [catalog, setCatalog] = useState<LearningCatalogResponse | null>(null);
  const [exams, setExams] = useState<StudentExamSummary[]>([]);
  const [currentUser, setCurrentUser] = useState<TeacherUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forceAuthOpen, setForceAuthOpen] = useState(false);

  const [activeAttempt, setActiveAttempt] = useState<SanitizedExamAttemptResponse | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cat, me, avail] = await Promise.all([
        learningClient.getCatalog(),
        learningClient.getMe(),
        examClient.getAvailableExams(),
      ]);
      setCatalog(cat);
      setCurrentUser(me);
      setExams(avail.exams);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les examens.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData, activeTab, refreshToken]);

  useEffect(() => {
    const unsub = subscribeCatalogUpdated(() => {
      void loadData();
    });
    return () => unsub();
  }, [loadData]);

  const handleStartAttempt = useCallback(
    async (exam: StudentExamSummary, accessCode?: string) => {
      if (!currentUser) {
        setForceAuthOpen(true);
        return;
      }
      const session = await examClient.startExam(exam.id, accessCode);
      setActiveAttempt(session);
    },
    [currentUser],
  );

  const handleInspectAttempt = useCallback(async (attemptId: string) => {
    const session = await examClient.getAttempt(attemptId);
    setActiveAttempt(session);
  }, []);

  const handleRequireAuth = useCallback(() => {
    setForceAuthOpen(true);
  }, []);

  return (
    <div className="scrollbar-navy flex-1 overflow-y-auto px-4 py-5 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-5 pb-10">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToChat}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/[0.12] bg-[#0B2348]/80 px-3 text-xs font-medium text-[#C3D1E6] transition-colors hover:border-[#FFD700]/40 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Accueil</span>
            </button>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#FFD700]">
                Examens &amp; Évaluations
              </div>
              <h1 className="text-lg font-bold text-white sm:text-xl">
                Espace Examens 2i AI Student
              </h1>
            </div>
          </div>

          {!activeAttempt && (
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/[0.1] px-3 text-xs text-[#C3D1E6] hover:border-white/25 hover:text-white disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Actualiser</span>
            </button>
          )}
        </div>

        {/* Auth Banner (hidden while actively writing an exam to keep focus) */}
        {(!activeAttempt || activeAttempt.attempt.status !== 'in_progress') && (
          <StudentAuthBanner
            currentUser={currentUser}
            forceOpenForm={forceAuthOpen}
            onAuthChange={(user) => {
              setCurrentUser(user);
              setForceAuthOpen(false);
              setRefreshToken((n) => n + 1);
            }}
            onCloseForm={() => setForceAuthOpen(false)}
          />
        )}

        {/* Active Exam Runner OR Attempt Result Detail OR Tabs */}
        {activeAttempt ? (
          activeAttempt.attempt.status === 'in_progress' ? (
            <ExamRunnerView
              initialSession={activeAttempt}
              onFinished={(graded) => {
                setActiveAttempt(graded);
                setRefreshToken((n) => n + 1);
              }}
              onExitToList={() => {
                setActiveAttempt(null);
                setRefreshToken((n) => n + 1);
              }}
            />
          ) : (
            <ExamAttemptDetailView
              data={activeAttempt}
              onBack={() => {
                setActiveAttempt(null);
                setRefreshToken((n) => n + 1);
              }}
            />
          )
        ) : (
          <>
            <nav
              aria-label="Navigation des examens"
              className="scrollbar-navy flex gap-1.5 overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#081C3F] p-1.5"
            >
              {EXAM_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSelectTab(tab.id)}
                    className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                      isActive
                        ? 'bg-[#FFD700] text-[#061735]'
                        : 'text-[#C3D1E6] hover:bg-[#0B2348] hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            {error && (
              <div className="rounded-2xl border border-red-400/35 bg-red-500/10 p-4 text-xs text-red-200">
                {error}
              </div>
            )}

            {catalog && (
              <>
                {activeTab === 'exam_personal' && (
                  <PersonalExamsView
                    catalog={catalog}
                    exams={exams}
                    currentUser={currentUser}
                    onRequireAuth={handleRequireAuth}
                    onExamCreated={() => setRefreshToken((n) => n + 1)}
                    onStartAttempt={handleStartAttempt}
                    onOpenLastAttempt={(id) => void handleInspectAttempt(id)}
                  />
                )}

                {activeTab === 'exam_official' && (
                  <OfficialExamsView
                    exams={exams}
                    onStartAttempt={handleStartAttempt}
                    onOpenLastAttempt={(id) => void handleInspectAttempt(id)}
                  />
                )}

                {activeTab === 'exam_available' && (
                  <AvailableExamsView
                    catalog={catalog}
                    exams={exams}
                    onStartAttempt={handleStartAttempt}
                    onOpenLastAttempt={(id) => void handleInspectAttempt(id)}
                  />
                )}

                {activeTab === 'exam_results' && (
                  <ExamResultsView
                    currentUser={currentUser}
                    refreshToken={refreshToken}
                    onRequireAuth={handleRequireAuth}
                    onInspectAttempt={(id) => void handleInspectAttempt(id)}
                  />
                )}

                {activeTab === 'exam_history' && (
                  <ExamHistoryView
                    currentUser={currentUser}
                    refreshToken={refreshToken}
                    onRequireAuth={handleRequireAuth}
                    onInspectAttempt={(id) => void handleInspectAttempt(id)}
                  />
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
