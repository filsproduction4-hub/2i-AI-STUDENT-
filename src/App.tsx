import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AboutView } from './components/AboutView';
import { ChatView } from './components/ChatView';
import { Header } from './components/Header';
import { HomeHero } from './components/HomeHero';
import { InputBar } from './components/InputBar';
import { KnowledgeLibraryView } from './components/KnowledgeLibraryView';
import { StudentClassHubView } from './components/classes/StudentClassHubView';
import { ExamsHubView } from './components/exams/ExamsHubView';
import { LearningHubView } from './components/learn/LearningHubView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { TeacherPortalView } from './components/TeacherPortalView';
import { CommunicationHubView } from './components/communication/CommunicationHubView';
import { StudentPersonalWorkspaceView } from './components/personal/StudentPersonalWorkspaceView';
import { AcademicIntelligenceView } from './components/analytics/AcademicIntelligenceView';
import { AuthModal } from './components/AuthModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  buildClientUserFromFirebase,
  deleteConversationFromFirestore,
  loadConversationsFromFirestore,
  saveConversationToFirestore,
  signOutFirebaseQuietly,
  subscribeFirebaseAuthState,
  syncFirebaseProfileToFirestore,
} from './lib/firebase';
import { aiProvider } from './services/aiClient';
import {
  isAdminPanelAuthorized,
  isTeacherAccount,
  subscribeAuthChanged,
} from './services/authSync';
import { getAuthToken, teacherClient } from './services/teacherClient';
import { knowledgeClient } from './services/knowledgeClient';
import { createConversationTitle, storageService } from './services/storage';
import type {
  Attachment,
  ChatMessage,
  ChatQuotaStatus,
  Conversation,
  PageId,
  UserSettings,
  TeacherUser,
} from './types';

function mergeConversations(
  localList: Conversation[],
  remoteList: Conversation[],
): Conversation[] {
  const byId = new Map<string, Conversation>();
  for (const c of remoteList) {
    byId.set(c.id, c);
  }
  for (const c of localList) {
    const prev = byId.get(c.id);
    if (!prev || c.updatedAt >= prev.updatedAt) {
      byId.set(c.id, c);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 60);
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>(() =>
    storageService.loadConversations(),
  );
  const [settings, setSettings] = useState<UserSettings>(() =>
    storageService.loadSettings(),
  );
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<PageId>('chat');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [initialKnowledgeItemId, setInitialKnowledgeItemId] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<TeacherUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [quota, setQuota] = useState<ChatQuotaStatus | null>(null);
  const [inputFocusSignal, setInputFocusSignal] = useState(0);
  const [domains, setDomains] = useState<Array<{ id: string; name: string }>>([]);

  const conversationsRef = useRef<Conversation[]>(conversations);
  const syncedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  const refreshQuota = useCallback(() => {
    teacherClient
      .getChatQuota()
      .then((q) => setQuota(q))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (getAuthToken()) {
      teacherClient.getMe().then((res) => setCurrentUser(res.user)).catch(() => {});
    }
    knowledgeClient.fetchDomains().then((d) => setDomains(d.map((dom) => ({ id: dom.id, name: dom.name })))).catch(() => {});
    const unsubscribeAuth = subscribeAuthChanged((nextUser) => {
      setCurrentUser(nextUser);
    });
    const unsubscribeFirebase = subscribeFirebaseAuthState((fbUser) => {
      if (!fbUser || getAuthToken()) return;
      const fallbackUser = buildClientUserFromFirebase(fbUser);
      void (async () => {
        try {
          const idToken = await fbUser.getIdToken();
          const user = await teacherClient.loginWithFirebaseToken(
            idToken,
            fbUser.displayName || undefined,
            fallbackUser,
          );
          setCurrentUser(user);
          void syncFirebaseProfileToFirestore().catch(() => {});
        } catch {
          // Keep current session untouched if backend rejects stale/unverified token
        }
      })();
    });
    return () => {
      unsubscribeAuth();
      unsubscribeFirebase();
    };
  }, []);

  // Refresh server-enforced quota whenever auth state changes
  useEffect(() => {
    refreshQuota();
  }, [currentUser, refreshQuota]);

  // On sign-in: preserve active guest conversation(s), merge with server (+ Firestore) history
  useEffect(() => {
    if (!currentUser) {
      syncedUserIdRef.current = null;
      return;
    }
    if (syncedUserIdRef.current === currentUser.id) return;
    syncedUserIdRef.current = currentUser.id;

    let cancelled = false;
    (async () => {
      try {
        const [serverRes, firestoreList] = await Promise.all([
          teacherClient.getUserConversations().catch(() => ({ conversations: [] as Conversation[] })),
          loadConversationsFromFirestore().catch(() => [] as Conversation[]),
        ]);
        if (cancelled) return;
        const remoteMerged = mergeConversations(serverRes.conversations, firestoreList);
        const finalMerged = mergeConversations(conversationsRef.current, remoteMerged);
        setConversations(finalMerged);
        if (finalMerged.length > 0) {
          void teacherClient.saveUserConversations(finalMerged).catch(() => {});
          await syncFirebaseProfileToFirestore().catch(() => {});
          if (cancelled) return;
          for (const conv of finalMerged.slice(0, 10)) {
            await saveConversationToFirestore(conv).catch(() => {});
          }
        }
      } catch {
        // Keep current in-memory conversations safely
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  useEffect(() => {
    if (
      activePage === 'teacher' &&
      !isAdminPanelAuthorized(currentUser) &&
      !isTeacherAccount(currentUser)
    ) {
      setActivePage('chat');
    }
  }, [activePage, currentUser]);

  const handleGlobalLogout = useCallback(() => {
    void signOutFirebaseQuietly().finally(() => {
      void teacherClient.logout().finally(() => {
        syncedUserIdRef.current = null;
        setCurrentUser(null);
        setConversations([]);
        setActiveConversationId(null);
        storageService.clearConversations();
        setActivePage((prev) => (prev === 'teacher' ? 'chat' : prev));
      });
    });
  }, []);

  const abortRef = useRef<AbortController | null>(null);

  // Persist conversations locally (for immediate UX) and debounce-sync to server + Firestore when signed in
  useEffect(() => {
    storageService.saveConversations(conversations);
    if (!currentUser || conversations.length === 0) return;
    const timer = window.setTimeout(() => {
      void teacherClient.saveUserConversations(conversations).catch(() => {});
      const newest = conversations[0];
      if (newest && newest.messages.length > 0) {
        void saveConversationToFirestore(newest).catch(() => {});
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [conversations, currentUser]);

  // Persist settings locally whenever they change
  useEffect(() => {
    storageService.saveSettings(settings);
  }, [settings]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId],
  );

  const handleStopGeneration = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsGenerating(false);
  }, []);

  const handleNewConversation = useCallback(() => {
    if (isGenerating) {
      handleStopGeneration();
    }
    setActiveConversationId(null);
    setActivePage('chat');
  }, [handleStopGeneration, isGenerating]);

  const handleGoHome = useCallback(() => {
    setActivePage('chat');
    setActiveConversationId(null);
  }, []);

  const handleSelectConversation = useCallback(
    (conversationId: string) => {
      if (isGenerating) {
        handleStopGeneration();
      }
      setActiveConversationId(conversationId);
      setActivePage('chat');
    },
    [handleStopGeneration, isGenerating],
  );

  const handleDeleteConversation = useCallback(
    (conversationId: string) => {
      if (conversationId === activeConversationId && isGenerating) {
        handleStopGeneration();
      }
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      if (activeConversationId === conversationId) {
        setActiveConversationId(null);
      }
      if (currentUser) {
        void teacherClient.deleteUserConversation(conversationId).catch(() => {});
        void deleteConversationFromFirestore(conversationId).catch(() => {});
      }
    },
    [activeConversationId, currentUser, handleStopGeneration, isGenerating],
  );

  const handleClearHistory = useCallback(() => {
    if (isGenerating) {
      handleStopGeneration();
    }
    setConversations([]);
    setActiveConversationId(null);
    storageService.clearConversations();
  }, [handleStopGeneration, isGenerating]);

  const handleUpdateSettings = useCallback((next: Partial<UserSettings>) => {
    setSettings((prev) => ({ ...prev, ...next }));
  }, []);

  const handleOpenKnowledgeItem = useCallback((id: string) => {
    setInitialKnowledgeItemId(id);
    setActivePage('courses');
  }, []);

  const runStream = useCallback(
    async (
      convId: string,
      assistantMsgId: string,
      userText: string,
      history: Array<{ role: 'user' | 'assistant'; content: string }>,
      attachments: Attachment[],
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setIsGenerating(true);

      let accumulated = '';
      let hadError = false;

      await aiProvider.streamMessage(
        {
          message: userText,
          history,
          attachments,
          signal: controller.signal,
        },
        (event) => {
          if (event.type === 'meta') {
            setConversations((prev) =>
              prev.map((c) => {
                if (c.id !== convId) return c;
                return {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          coverage: event.coverage,
                          detectedDomain: event.detectedDomain,
                          searchMode: event.searchMode,
                          citations: event.citations,
                          missingAspects: event.missingAspects,
                          usedAttachmentAnalysis: event.usedAttachmentAnalysis,
                        }
                      : m,
                  ),
                };
              }),
            );
          } else if (event.type === 'quota') {
            const { type: _t, ...nextQuota } = event;
            setQuota(nextQuota);
          } else if (event.type === 'delta') {
            accumulated += event.text;
            setConversations((prev) =>
              prev.map((c) => {
                if (c.id !== convId) return c;
                return {
                  ...c,
                  updatedAt: Date.now(),
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, content: accumulated } : m,
                  ),
                };
              }),
            );
          } else if (event.type === 'error') {
            hadError = true;
            if (event.quota) {
              setQuota(event.quota);
            } else if (event.code === 'DAILY_LIMIT_REACHED') {
              refreshQuota();
            }
            setConversations((prev) =>
              prev.map((c) => {
                if (c.id !== convId) return c;
                return {
                  ...c,
                  updatedAt: Date.now(),
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          content: accumulated,
                          isError: true,
                          error: event.message,
                        }
                      : m,
                  ),
                };
              }),
            );
          }
        },
      );

      if (!hadError && !accumulated.trim() && !controller.signal.aborted) {
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== convId) return c;
            return {
              ...c,
              messages: c.messages.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      isError: true,
                      error:
                        "Aucune réponse n'a été reçue du serveur. Vérifie ta connexion et réessaie.",
                    }
                  : m,
              ),
            };
          }),
        );
      }

      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsGenerating(false);
    },
    [refreshQuota],
  );

  const handleSendMessage = useCallback(
    async (rawText: string, attachments: Attachment[], forceNewConversation = false) => {
      const text = rawText.trim();
      if (!text && attachments.length === 0) return;

      const now = Date.now();
      const userMsg: ChatMessage = {
        id: createId('msg'),
        role: 'user',
        content: text,
        createdAt: now,
        attachments:
          attachments.length > 0
            ? attachments.map((a) => ({
                id: a.id,
                name: a.name,
                mimeType: a.mimeType,
                size: a.size,
                previewUrl: a.previewUrl,
              }))
            : undefined,
      };
      const assistantMsg: ChatMessage = {
        id: createId('msg'),
        role: 'assistant',
        content: '',
        createdAt: now + 1,
      };

      let targetConvId = forceNewConversation ? null : activeConversationId;
      let priorHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [];

      if (!targetConvId || !conversations.some((c) => c.id === targetConvId)) {
        targetConvId = createId('conv');
        const titleSource = text || attachments[0]?.name || 'Document joint';
        const newConv: Conversation = {
          id: targetConvId,
          title: createConversationTitle(titleSource),
          createdAt: now,
          updatedAt: now,
          messages: [userMsg, assistantMsg],
        };
        setConversations((prev) => [newConv, ...prev]);
        setActiveConversationId(targetConvId);
      } else {
        const existing = conversations.find((c) => c.id === targetConvId);
        priorHistory = (existing?.messages ?? [])
          .filter((m) => !m.isError && m.content.trim())
          .map((m) => ({ role: m.role, content: m.content }));

        setConversations((prev) => {
          const updated = prev.map((c) =>
            c.id === targetConvId
              ? {
                  ...c,
                  updatedAt: now,
                  messages: [...c.messages, userMsg, assistantMsg],
                }
              : c,
          );
          return updated.sort((a, b) => b.updatedAt - a.updatedAt);
        });
      }

      setActivePage('chat');
      await runStream(targetConvId, assistantMsg.id, text, priorHistory, attachments);
    },
    [activeConversationId, conversations, runStream],
  );

  const handleRetryLast = useCallback(async () => {
    if (!activeConversation || isGenerating) return;
    const msgs = activeConversation.messages;
    if (msgs.length < 2) return;

    const lastMsg = msgs[msgs.length - 1];
    const prevUserMsg = msgs[msgs.length - 2];
    if (!lastMsg.isError || prevUserMsg.role !== 'user') return;

    const priorHistory = msgs
      .slice(0, -2)
      .filter((m) => !m.isError && m.content.trim())
      .map((m) => ({ role: m.role, content: m.content }));

    const newAssistantMsgId = createId('msg');
    const replacementAssistant: ChatMessage = {
      id: newAssistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              updatedAt: Date.now(),
              messages: [...c.messages.slice(0, -1), replacementAssistant],
            }
          : c,
      ),
    );

    await runStream(
      activeConversation.id,
      newAssistantMsgId,
      prevUserMsg.content,
      priorHistory,
      [],
    );
  }, [activeConversation, isGenerating, runStream]);

  const handlePromptFromPage = useCallback(
    (prompt: string) => {
      if (isGenerating) {
        handleStopGeneration();
      }
      void handleSendMessage(prompt, [], true);
    },
    [handleSendMessage, handleStopGeneration, isGenerating],
  );

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#061735] text-white">
      <PWAInstallButton variant="banner" />
      <Header
        customLogoUrl={settings.customLogoDataUrl}
        onOpenMenu={() => setSidebarOpen(true)}
        onNewConversation={handleNewConversation}
        onGoHome={handleGoHome}
      />

      <Sidebar
        isOpen={sidebarOpen}
        activePage={activePage}
        activeConversationId={activeConversationId}
        conversations={conversations}
        customLogoUrl={settings.customLogoDataUrl}
        currentUser={currentUser}
        onClose={() => setSidebarOpen(false)}
        onSelectPage={setActivePage}
        onNewConversation={handleNewConversation}
        onSelectConversation={handleSelectConversation}
        onDeleteConversation={handleDeleteConversation}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        onLogout={handleGlobalLogout}
      />

      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {activePage === 'chat' && (
          <>
            {activeConversation && activeConversation.messages.length > 0 ? (
              <ChatView
                messages={activeConversation.messages}
                isGenerating={isGenerating}
                customLogoUrl={settings.customLogoDataUrl}
                fontScale={settings.fontScale}
                onRetryLast={handleRetryLast}
                onOpenKnowledgeItem={handleOpenKnowledgeItem}
              />
            ) : (
              <HomeHero
                customLogoUrl={settings.customLogoDataUrl}
                currentUser={currentUser}
                quota={quota}
                onContinueWithoutAccount={() => setInputFocusSignal((n) => n + 1)}
                onOpenAuthModal={() => setAuthModalOpen(true)}
                onSelectPrompt={(prompt) => void handleSendMessage(prompt, [])}
              />
            )}

            <InputBar
              isGenerating={isGenerating}
              quota={quota}
              focusSignal={inputFocusSignal}
              onOpenAuthModal={() => setAuthModalOpen(true)}
              onSend={(text, atts) => void handleSendMessage(text, atts)}
              onStop={handleStopGeneration}
            />
          </>
        )}

        {activePage === 'courses' && (
          <KnowledgeLibraryView
            initialItemId={initialKnowledgeItemId}
            onClearInitialItem={() => setInitialKnowledgeItemId(null)}
            onBackToChat={() => setActivePage('chat')}
            onAskAboutTopic={handlePromptFromPage}
          />
        )}

        {(activePage === 'revisions' ||
          activePage === 'exercises' ||
          activePage === 'assessments' ||
          activePage === 'learn_results' ||
          activePage === 'learn_history') && (
          <LearningHubView
            activeTab={activePage}
            onSelectTab={setActivePage}
            onBackToChat={() => setActivePage('chat')}
          />
        )}

        {(activePage === 'exam_personal' ||
          activePage === 'exam_official' ||
          activePage === 'exam_available' ||
          activePage === 'exam_results' ||
          activePage === 'exam_history') && (
          <ExamsHubView
            activeTab={activePage}
            onSelectTab={setActivePage}
            onBackToChat={() => setActivePage('chat')}
          />
        )}

        {(activePage === 'my_class' ||
          activePage === 'my_groups' ||
          activePage === 'my_teachers' ||
          activePage === 'my_announcements' ||
          activePage === 'my_progression') && (
          <StudentClassHubView
            activeTab={activePage}
            onSelectTab={setActivePage}
            onBackToChat={() => setActivePage('chat')}
          />
        )}

        {activePage === 'settings' && (
          <SettingsView
            settings={settings}
            conversationCount={conversations.length}
            conversations={conversations}
            onUpdateSettings={handleUpdateSettings}
            onClearHistory={handleClearHistory}
            onBackToChat={() => setActivePage('chat')}
          />
        )}

        {activePage === 'about' && (
          <AboutView
            customLogoUrl={settings.customLogoDataUrl}
            onBackToChat={() => setActivePage('chat')}
          />
        )}

        {activePage === 'communication' && (
          <div className="flex-1 overflow-y-auto p-6 bg-[#061735]">
            <CommunicationHubView currentUser={currentUser} domains={domains} />
          </div>
        )}

        {activePage === 'personal_workspace' && (
          <div className="flex-1 overflow-y-auto p-6 bg-[#061735]">
            <StudentPersonalWorkspaceView currentUser={currentUser} domains={domains} />
          </div>
        )}

        {activePage === 'academic_intelligence' && (
          <div className="flex-1 overflow-y-auto p-6 bg-[#061735]">
            <AcademicIntelligenceView
              currentUser={currentUser}
              onNavigatePage={(page) => setActivePage(page)}
              onBackToChat={() => setActivePage('chat')}
            />
          </div>
        )}

        {activePage === 'teacher' &&
          (isAdminPanelAuthorized(currentUser) || isTeacherAccount(currentUser)) && (
            <TeacherPortalView onBackToChat={() => setActivePage('chat')} />
          )}
      </main>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(user) => {
          setCurrentUser(user);
        }}
      />
      <OfflineIndicator />
    </div>
  );
}
