import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  ClipboardCheck,
  History,
  NotebookPen,
  PenTool,
  RefreshCw,
} from 'lucide-react';
import { subscribeCatalogUpdated } from '../../services/domainSync';
import { learningClient } from '../../services/learningClient';
import type { LearningCatalogResponse, PageId, TeacherUser } from '../../types';
import { ExercisesModeView } from './ExercisesModeView';
import { QuizModeView } from './QuizModeView';
import { RevisionModeView } from './RevisionModeView';
import { StudentAuthBanner } from './StudentAuthBanner';
import { StudentDashboardView } from './StudentDashboardView';
import { StudentHistoryView } from './StudentHistoryView';

export type LearnTabId =
  | 'revisions'
  | 'exercises'
  | 'assessments'
  | 'learn_results'
  | 'learn_history';

interface LearningHubViewProps {
  activeTab: LearnTabId;
  onSelectTab: (tab: PageId) => void;
  onBackToChat: () => void;
}

const LEARN_TABS: Array<{ id: LearnTabId; label: string; icon: typeof NotebookPen }> = [
  { id: 'revisions', label: 'Révision', icon: NotebookPen },
  { id: 'exercises', label: 'Exercices', icon: PenTool },
  { id: 'assessments', label: 'Interrogation', icon: ClipboardCheck },
  { id: 'learn_results', label: 'Mes résultats', icon: BarChart3 },
  { id: 'learn_history', label: 'Mon historique', icon: History },
];

export function LearningHubView({
  activeTab,
  onSelectTab,
  onBackToChat,
}: LearningHubViewProps) {
  const [catalog, setCatalog] = useState<LearningCatalogResponse | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [currentUser, setCurrentUser] = useState<TeacherUser | null>(null);
  const [forceAuthOpen, setForceAuthOpen] = useState(false);
  const [revisionKnowledgeId, setRevisionKnowledgeId] = useState<string | null>(null);
  const [statsRefreshToken, setStatsRefreshToken] = useState(0);

  const loadData = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const [cat, me] = await Promise.all([
        learningClient.getCatalog(),
        learningClient.getMe(),
      ]);
      setCatalog(cat);
      setCurrentUser(me);
    } catch (err) {
      setCatalogError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les cours publiés.',
      );
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData, activeTab]);

  useEffect(() => {
    const unsubscribe = subscribeCatalogUpdated(() => {
      void loadData();
    });
    const onFocus = () => {
      void loadData();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadData();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubscribe();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loadData]);

  const handleJumpToRevision = useCallback(
    (knowledgeId: string) => {
      setRevisionKnowledgeId(knowledgeId);
      onSelectTab('revisions');
    },
    [onSelectTab],
  );

  const handleStatsUpdated = useCallback(() => {
    setStatsRefreshToken((n) => n + 1);
  }, []);

  const handleRequireAuth = useCallback(() => {
    setForceAuthOpen(true);
  }, []);

  return (
    <div className="scrollbar-navy flex-1 overflow-y-auto px-4 py-5 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-5 pb-8">
        {/* Header Bar */}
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
                Apprendre
              </div>
              <h1 className="text-lg font-bold text-white sm:text-xl">
                Mode Apprentissage &amp; Révision
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadData()}
            disabled={catalogLoading}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/[0.1] px-3 text-xs text-[#C3D1E6] hover:border-white/25 hover:text-white disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${catalogLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Actualiser les cours</span>
          </button>
        </div>

        {/* Student Auth Banner */}
        <StudentAuthBanner
          currentUser={currentUser}
          forceOpenForm={forceAuthOpen}
          onAuthChange={(user) => {
            setCurrentUser(user);
            setForceAuthOpen(false);
            handleStatsUpdated();
          }}
          onCloseForm={() => setForceAuthOpen(false)}
        />

        {/* Sub-navigation Tabs */}
        <nav
          aria-label="Modes d'apprentissage"
          className="scrollbar-navy flex gap-1.5 overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#081C3F] p-1.5"
        >
          {LEARN_TABS.map((tab) => {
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

        {/* Active View Content */}
        {catalogLoading && !catalog ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/70 p-8 text-center text-xs text-[#9FB3D1]">
            Chargement des connaissances publiées...
          </div>
        ) : catalogError ? (
          <div className="rounded-2xl border border-red-400/30 bg-red-500/10 p-5 text-xs text-red-200">
            {catalogError}
          </div>
        ) : catalog ? (
          <>
            {activeTab === 'revisions' && (
              <RevisionModeView
                catalog={catalog}
                currentUser={currentUser}
                initialKnowledgeId={revisionKnowledgeId}
                onClearInitialKnowledge={() => setRevisionKnowledgeId(null)}
                onRequireAuth={handleRequireAuth}
                onStatsUpdated={handleStatsUpdated}
              />
            )}

            {activeTab === 'exercises' && (
              <ExercisesModeView
                catalog={catalog}
                currentUser={currentUser}
                onRequireAuth={handleRequireAuth}
                onJumpToRevision={handleJumpToRevision}
                onStatsUpdated={handleStatsUpdated}
              />
            )}

            {activeTab === 'assessments' && (
              <QuizModeView
                catalog={catalog}
                currentUser={currentUser}
                onRequireAuth={handleRequireAuth}
                onJumpToRevision={handleJumpToRevision}
                onOpenHistory={() => onSelectTab('learn_history')}
                onStatsUpdated={handleStatsUpdated}
              />
            )}

            {activeTab === 'learn_results' && (
              <StudentDashboardView
                currentUser={currentUser}
                refreshToken={statsRefreshToken}
                onRequireAuth={handleRequireAuth}
              />
            )}

            {activeTab === 'learn_history' && (
              <StudentHistoryView
                currentUser={currentUser}
                refreshToken={statsRefreshToken}
                onRequireAuth={handleRequireAuth}
                onJumpToRevision={handleJumpToRevision}
              />
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
