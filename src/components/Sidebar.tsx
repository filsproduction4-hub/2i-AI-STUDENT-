import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  GraduationCap,
  History,
  Info,
  Layers,
  LogIn,
  LogOut,
  Megaphone,
  MessageCircle,
  MessageSquarePlus,
  NotebookPen,
  PenTool,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { BRAND } from '../config/brand';
import { isAdminPanelAuthorized, isTeacherAccount } from '../services/authSync';
import { subscribeCatalogUpdated } from '../services/domainSync';
import { knowledgeClient } from '../services/knowledgeClient';
import type { Conversation, PageId, TeacherUser } from '../types';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  isOpen: boolean;
  activePage: PageId;
  activeConversationId: string | null;
  conversations: Conversation[];
  customLogoUrl: string | null;
  currentUser: TeacherUser | null;
  onClose: () => void;
  onSelectPage: (page: PageId) => void;
  onNewConversation: () => void;
  onSelectConversation: (conversationId: string) => void;
  onDeleteConversation: (conversationId: string) => void;
  onOpenAuthModal: () => void;
  onLogout: () => void;
}

interface NavItem {
  id: Exclude<PageId, 'chat'>;
  label: string;
  icon: typeof BookOpen;
}

const APPRENDRE_NAV: NavItem[] = [
  { id: 'revisions', label: 'Révision', icon: NotebookPen },
  { id: 'exercises', label: 'Exercices', icon: PenTool },
  { id: 'assessments', label: 'Interrogation', icon: ClipboardCheck },
  { id: 'learn_results', label: 'Mes résultats', icon: BarChart3 },
  { id: 'learn_history', label: 'Mon historique', icon: History },
];

const EXAMENS_NAV: NavItem[] = [
  { id: 'exam_personal', label: 'Examens personnels', icon: PenTool },
  { id: 'exam_official', label: 'Examens officiels', icon: ShieldCheck },
  { id: 'exam_available', label: 'Examens disponibles', icon: ClipboardList },
  { id: 'exam_results', label: 'Mes résultats', icon: Award },
  { id: 'exam_history', label: 'Mon historique', icon: History },
];

const MA_CLASSE_NAV: NavItem[] = [
  { id: 'my_class', label: 'Ma classe', icon: GraduationCap },
  { id: 'my_groups', label: 'Mes groupes', icon: Layers },
  { id: 'my_teachers', label: 'Mes enseignants', icon: Users },
  { id: 'my_announcements', label: 'Annonces', icon: Megaphone },
  { id: 'my_progression', label: 'Ma progression', icon: BarChart3 },
];

const COMMUNICATION_NAV: NavItem[] = [
  { id: 'communication', label: 'Communication', icon: MessageCircle },
];

const MON_ESPACE_NAV: NavItem[] = [
  { id: 'personal_workspace', label: 'Mon Espace', icon: BookOpen },
];

const ANALYSE_NAV: NavItem[] = [
  { id: 'academic_intelligence', label: 'Analyse académique', icon: BarChart3 },
];

const LEARNING_NAV: NavItem[] = [
  { id: 'courses', label: 'Bibliothèque de cours', icon: BookOpen },
];

const UTILITY_NAV: NavItem[] = [
  { id: 'settings', label: 'Paramètres', icon: Settings },
  { id: 'about', label: 'À propos', icon: Info },
];

function groupConversationsByDate(conversations: Conversation[]) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;

  const today: Conversation[] = [];
  const yesterday: Conversation[] = [];
  const older: Conversation[] = [];

  for (const conv of conversations) {
    if (conv.updatedAt >= startOfToday) {
      today.push(conv);
    } else if (conv.updatedAt >= startOfYesterday) {
      yesterday.push(conv);
    } else {
      older.push(conv);
    }
  }

  return [
    { label: "Aujourd'hui", items: today },
    { label: 'Hier', items: yesterday },
    { label: 'Plus tôt', items: older },
  ].filter((group) => group.items.length > 0);
}

export function Sidebar({
  isOpen,
  activePage,
  activeConversationId,
  conversations,
  customLogoUrl,
  currentUser,
  onClose,
  onSelectPage,
  onNewConversation,
  onSelectConversation,
  onDeleteConversation,
  onOpenAuthModal,
  onLogout,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeDomainNames, setActiveDomainNames] = useState<string[]>([]);

  useEffect(() => {
    let mounted = true;
    const loadDomains = () => {
      knowledgeClient
        .fetchDomains()
        .then((domains) => {
          if (mounted) setActiveDomainNames(domains.map((d) => d.name));
        })
        .catch(() => {
          // ignore if offline
        });
    };
    loadDomains();
    const unsub = subscribeCatalogUpdated(loadDomains);
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q)),
    );
  }, [conversations, searchQuery]);

  const groups = useMemo(
    () => groupConversationsByDate(filteredConversations),
    [filteredConversations],
  );

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className={`fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] transition-opacity duration-200 ${
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      {/* Drawer */}
      <aside
        role="dialog"
        aria-modal={isOpen}
        aria-label="Menu principal 2i AI Student"
        className={`safe-top safe-bottom fixed inset-y-0 left-0 z-50 flex w-[min(86vw,320px)] flex-col border-r border-white/[0.08] bg-[#081C3F] shadow-2xl shadow-black/50 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Top brand bar */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/[0.08] px-4">
          <div className="flex items-center gap-2.5">
            <BrandLogo customLogoUrl={customLogoUrl} size={30} />
            <span className="text-[15px] font-semibold tracking-tight text-white">
              {BRAND.name}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le menu"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-[#9FB3D1] transition-colors hover:bg-[#0B2348] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* New conversation CTA */}
        <div className="px-3 pt-4 pb-2">
          <button
            type="button"
            onClick={() => {
              onNewConversation();
              onClose();
            }}
            className="flex min-h-[46px] w-full items-center gap-3 rounded-xl bg-[#FFD700] px-4 py-2.5 text-sm font-semibold text-[#061735] transition-colors duration-150 hover:bg-[#FFE44D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <MessageSquarePlus className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">Nouvelle conversation</span>
          </button>
        </div>

        {/* Scrollable content */}
        <div className="scrollbar-navy flex-1 overflow-y-auto px-3 py-2">
          {/* History section */}
          <section className="mb-5">
            <div className="mb-2 flex items-center gap-2 px-2 text-xs font-medium text-[#9FB3D1]">
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Historique des conversations</span>
            </div>

            {conversations.length > 0 && (
              <div className="relative mb-2 px-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-4 h-3.5 w-3.5 -translate-y-1/2 text-[#9FB3D1]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher..."
                  aria-label="Rechercher dans l'historique"
                  className="h-10 w-full rounded-lg border border-white/[0.08] bg-[#061735] pr-3 pl-9 text-xs text-white placeholder:text-[#9FB3D1]/70 focus:border-[#FFD700]/60 focus:outline-none"
                />
              </div>
            )}

            {conversations.length === 0 ? (
              <p className="px-2 py-2 text-xs leading-relaxed text-[#9FB3D1]/80">
                Tes échanges apparaîtront ici et seront conservés localement sur cet appareil.
              </p>
            ) : groups.length === 0 ? (
              <p className="px-2 py-2 text-xs text-[#9FB3D1]/80">
                Aucun résultat pour « {searchQuery} ».
              </p>
            ) : (
              <div className="space-y-3">
                {groups.map((group) => (
                  <div key={group.label}>
                    <div className="mb-1 px-2 text-[11px] font-medium text-[#9FB3D1]/70">
                      {group.label}
                    </div>
                    <ul className="space-y-0.5">
                      {group.items.map((conv) => {
                        const isActive =
                          activePage === 'chat' && conv.id === activeConversationId;
                        return (
                          <li key={conv.id} className="group flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectConversation(conv.id);
                                onClose();
                              }}
                              className={`flex min-h-[42px] min-w-0 flex-1 items-center rounded-lg px-2.5 text-left text-xs transition-colors ${
                                isActive
                                  ? 'bg-[#0B2348] font-medium text-[#FFD700]'
                                  : 'text-[#C3D1E6] hover:bg-[#0B2348]/70 hover:text-white'
                              }`}
                            >
                              <span className="truncate">{conv.title}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteConversation(conv.id)}
                              aria-label={`Supprimer ${conv.title}`}
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#9FB3D1]/60 transition-colors hover:bg-red-500/15 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="my-4 h-px bg-white/[0.08]" />

          {/* APPRENDRE section */}
          <section aria-label="Apprendre" className="mb-4">
            <div className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-wider text-[#FFD700]">
              Apprendre
            </div>
            <nav aria-label="Section Apprendre" className="space-y-1">
              {APPRENDRE_NAV.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectPage(item.id);
                      onClose();
                    }}
                    className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors ${
                      isActive
                        ? 'bg-[#0B2348] font-semibold text-[#FFD700]'
                        : 'text-[#C3D1E6] hover:bg-[#0B2348]/70 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </section>

          {/* EXAMENS section */}
          <section aria-label="Examens" className="mb-4">
            <div className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-wider text-[#FFD700]">
              Examens
            </div>
            <nav aria-label="Section Examens" className="space-y-1">
              {EXAMENS_NAV.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectPage(item.id);
                      onClose();
                    }}
                    className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors ${
                      isActive
                        ? 'bg-[#0B2348] font-semibold text-[#FFD700]'
                        : 'text-[#C3D1E6] hover:bg-[#0B2348]/70 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </section>

          {/* MA CLASSE section */}
          <section aria-label="Ma classe" className="mb-4">
            <div className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-wider text-[#FFD700]">
              Ma classe
            </div>
            <nav aria-label="Section Ma classe" className="space-y-1">
              {MA_CLASSE_NAV.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectPage(item.id);
                      onClose();
                    }}
                    className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors ${
                      isActive
                        ? 'bg-[#0B2348] font-semibold text-[#FFD700]'
                        : 'text-[#C3D1E6] hover:bg-[#0B2348]/70 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </section>

          {/* Course Library */}
          <nav aria-label="Espaces pédagogiques" className="space-y-1">
            {LEARNING_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectPage(item.id);
                    onClose();
                  }}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors ${
                    isActive
                      ? 'bg-[#0B2348] font-semibold text-[#FFD700]'
                      : 'text-[#C3D1E6] hover:bg-[#0B2348]/70 hover:text-white'
                  }`}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Communication Nav */}
          <nav aria-label="Communication" className="space-y-1 mt-1">
            {COMMUNICATION_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectPage(item.id);
                    onClose();
                  }}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors ${
                    isActive
                      ? 'bg-[#0B2348] font-semibold text-[#FFD700]'
                      : 'text-[#C3D1E6] hover:bg-[#0B2348]/70 hover:text-white'
                  }`}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Mon Espace Nav */}
          <nav aria-label="Mon Espace" className="space-y-1 mt-1">
            {MON_ESPACE_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectPage(item.id);
                    onClose();
                  }}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors ${
                    isActive
                      ? 'bg-[#0B2348] font-semibold text-[#FFD700]'
                      : 'text-[#C3D1E6] hover:bg-[#0B2348]/70 hover:text-white'
                  }`}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Analyse Académique Nav */}
          <nav aria-label="Analyse Académique" className="space-y-1 mt-1">
            {ANALYSE_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectPage(item.id);
                    onClose();
                  }}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors ${
                    isActive
                      ? 'bg-[#0B2348] font-semibold text-[#FFD700]'
                      : 'text-[#C3D1E6] hover:bg-[#0B2348]/70 hover:text-white'
                  }`}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="my-4 h-px bg-white/[0.08]" />

          {/* Utility sections */}
          <nav aria-label="Application" className="space-y-1">
            {UTILITY_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectPage(item.id);
                    onClose();
                  }}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors ${
                    isActive
                      ? 'bg-[#0B2348] font-semibold text-[#FFD700]'
                      : 'text-[#C3D1E6] hover:bg-[#0B2348]/70 hover:text-white'
                  }`}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Role-gated admin/teacher entry + auth footer */}
        <div className="border-t border-white/[0.08] px-3 py-2.5 space-y-2">
          <PWAInstallButton variant="sidebar" />
          {isAdminPanelAuthorized(currentUser) && (
            <button
              type="button"
              onClick={() => {
                onSelectPage('teacher');
                onClose();
              }}
              className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 text-left text-xs font-semibold transition-colors ${
                activePage === 'teacher'
                  ? 'bg-[#FFD700] text-[#061735]'
                  : 'border border-[#FFD700]/30 bg-[#FFD700]/10 text-[#FFD700] hover:bg-[#FFD700]/20'
              }`}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Panneau d’administration</span>
            </button>
          )}

          {!isAdminPanelAuthorized(currentUser) && isTeacherAccount(currentUser) && (
            <button
              type="button"
              onClick={() => {
                onSelectPage('teacher');
                onClose();
              }}
              className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 text-left text-xs font-medium transition-colors ${
                activePage === 'teacher'
                  ? 'bg-[#0B2348] text-[#FFD700]'
                  : 'text-[#9FB3D1] hover:bg-[#0B2348]/70 hover:text-white'
              }`}
            >
              <GraduationCap className="h-4 w-4 shrink-0 text-[#FFD700]/80" aria-hidden="true" />
              <span className="truncate">Espace enseignants</span>
            </button>
          )}

          {currentUser ? (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[#061735]/70 px-3 py-2">
              <div className="min-w-0">
                <div className="truncate text-xs font-medium text-white">
                  {currentUser.fullName}
                </div>
                <div className="truncate text-[11px] text-[#9FB3D1]">
                  {currentUser.email}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onLogout();
                  onClose();
                }}
                title="Se déconnecter"
                aria-label="Se déconnecter"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9FB3D1] transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuthModal();
              }}
              className="flex min-h-[40px] w-full items-center gap-3 rounded-xl px-3 text-left text-xs font-medium text-[#9FB3D1] transition-colors hover:bg-[#0B2348]/70 hover:text-white"
            >
              <LogIn className="h-4 w-4 shrink-0 text-[#FFD700]/80" aria-hidden="true" />
              <span className="truncate">Se connecter</span>
            </button>
          )}

          <div className="px-2 pb-1 text-[11px] text-[#9FB3D1]/70">
            {activeDomainNames.length > 0
              ? activeDomainNames.join(' · ')
              : 'Banque · Finance · Assurance'}
          </div>
        </div>
      </aside>
    </>
  );
}
