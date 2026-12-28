import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Award,
  BookPlus,
  Building2,
  CheckSquare,
  FileUp,
  GraduationCap,
  HelpCircle,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  ShieldCheck,
  Sigma,
  Users,
} from 'lucide-react';
import { isAdminPanelAuthorized, isTeacherAccount } from '../services/authSync';
import { teacherClient } from '../services/teacherClient';
import type {
  AuthStatus,
  KnowledgeDraftPrefill,
  TeacherDomain,
  TeacherKnowledgeItem,
  TeacherUser,
} from '../types';
import { AuditHistoryView } from './teacher/AuditHistoryView';
import { BrainDiagnosticsView } from './teacher/BrainDiagnosticsView';
import { DocumentImportView } from './teacher/DocumentImportView';
import { FormulasManager } from './teacher/FormulasManager';
import { LearningRequestsView } from './teacher/LearningRequestsView';
import { TeacherDashboard } from './teacher/TeacherDashboard';
import { TeacherClassesView } from './teacher/TeacherClassesView';
import { TeacherExamsView } from './teacher/TeacherExamsView';
import { SchoolAdminView } from './teacher/SchoolAdminView';
import { TeachersAdminView } from './teacher/TeachersAdminView';
import { TeachKnowledgeForm } from './teacher/TeachKnowledgeForm';
import { ValidationQueue } from './teacher/ValidationQueue';

interface TeacherPortalViewProps {
  onBackToChat: () => void;
}

type TeacherTab =
  | 'dashboard'
  | 'teach'
  | 'validation'
  | 'formulas'
  | 'documents'
  | 'exams'
  | 'classes'
  | 'requests'
  | 'school_admin'
  | 'teachers'
  | 'brain'
  | 'audit';

const inputCls =
  'min-h-[46px] w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3.5 text-sm text-white placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none';

export function TeacherPortalView({ onBackToChat }: TeacherPortalViewProps) {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [user, setUser] = useState<TeacherUser | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);

  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [resetMode, setResetMode] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<TeacherTab>('dashboard');
  const [domains, setDomains] = useState<TeacherDomain[]>([]);
  const [prefill, setPrefill] = useState<KnowledgeDraftPrefill | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 5000);
  }, []);

  const loadDomains = useCallback(async (includeInactive = false) => {
    try {
      const res = await teacherClient.getDomains(includeInactive);
      setDomains(res.domains);
    } catch {
      // handled silently if unauthenticated
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      setLoadingAuth(true);
      try {
        const status = await teacherClient.getAuthStatus();
        if (!cancelled) setAuthStatus(status);
        try {
          const me = await teacherClient.getMe();
          if (!cancelled) {
            setUser(me.user);
            await loadDomains(isAdminPanelAuthorized(me.user));
          }
        } catch {
          // Not logged in yet (expected)
        }
      } catch (err) {
        if (!cancelled) {
          setAuthError(
            err instanceof Error
              ? err.message
              : 'Impossible de contacter le serveur d’authentification.',
          );
        }
      } finally {
        if (!cancelled) setLoadingAuth(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [loadDomains]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const admin = await teacherClient.bootstrapAdmin(email, fullName, password);
      setUser(admin);
      setPassword('');
      await loadDomains(isAdminPanelAuthorized(admin));
      showNotice('Compte administrateur principal créé avec succès.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur lors de la création.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    setAuthBusy(true);
    try {
      if (resetMode) {
        const res = await teacherClient.requestPasswordReset(email);
        setAuthNotice(res.message);
        return;
      }
      const logged = await teacherClient.login(email, password);
      setUser(logged);
      setPassword('');
      await loadDomains(isAdminPanelAuthorized(logged));
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Identifiants invalides.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await teacherClient.logout();
    setUser(null);
    setActiveTab('dashboard');
    setPrefill(null);
    onBackToChat();
  };

  const handleOpenDraftPrefill = (draft: KnowledgeDraftPrefill) => {
    setPrefill(draft);
    setActiveTab('teach');
  };

  const handleEditKnowledgeItem = (item: TeacherKnowledgeItem) => {
    setPrefill({ editingItem: item });
    setActiveTab('teach');
  };

  if (loadingAuth) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-sm text-[#9FB3D1]">
        Vérification de l’espace enseignants...
      </div>
    );
  }

  // Unauthenticated gate (Bootstrap Admin OR Login)
  if (!user) {
    const isBootstrap = Boolean(authStatus?.bootstrapAllowed);
    return (
      <div className="scrollbar-navy flex-1 overflow-y-auto px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-md space-y-6">
          <button
            type="button"
            onClick={onBackToChat}
            className="inline-flex min-h-[42px] items-center gap-2 text-xs font-medium text-[#9FB3D1] hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Retour à l’assistant étudiant</span>
          </button>

          <div className="rounded-2xl border border-white/[0.12] bg-[#0B2348] p-6 shadow-xl shadow-black/30">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FFD700]/15 text-[#FFD700]">
                {isBootstrap ? <ShieldCheck className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
              </div>
              <div>
                <h1 className="text-lg font-bold text-white">
                  {isBootstrap
                    ? 'Initialisation administrateur'
                    : 'Panneau des enseignants'}
                </h1>
                <p className="text-xs text-[#9FB3D1]">
                  {isBootstrap
                    ? 'Aucun administrateur n’est encore créé. Configure le compte principal.'
                    : 'Accès sécurisé vérifié côté serveur.'}
                </p>
              </div>
            </div>

            {authError && (
              <div className="mb-4 rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
                {authError}
              </div>
            )}

            {authNotice && (
              <div className="mb-4 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
                {authNotice}
              </div>
            )}

            <form
              onSubmit={isBootstrap ? handleBootstrap : handleLogin}
              className="space-y-4"
            >
              {isBootstrap && (
                <div>
                  <label className="mb-1.5 block text-xs text-[#C3D1E6]">Nom complet</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ex. : Directeur pédagogique"
                    className={inputCls}
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs text-[#C3D1E6]">Adresse e-mail</label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="enseignant@ecole.fr"
                  className={inputCls}
                />
              </div>

              {(!resetMode || isBootstrap) && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="block text-xs text-[#C3D1E6]">
                      Mot de passe {isBootstrap ? '(8 caractères min.)' : ''}
                    </label>
                    {!isBootstrap && (
                      <button
                        type="button"
                        onClick={() => {
                          setResetMode(true);
                          setAuthError(null);
                          setAuthNotice(null);
                        }}
                        className="text-[11px] font-medium text-[#FFD700] hover:underline"
                      >
                        Mot de passe oublié ?
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    required
                    autoComplete={isBootstrap ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={inputCls}
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="min-h-[48px] w-full rounded-xl bg-[#FFD700] text-sm font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] disabled:opacity-60"
              >
                {authBusy
                  ? 'Vérification...'
                  : isBootstrap
                    ? 'Créer l’administrateur principal'
                    : resetMode
                      ? 'Envoyer le lien de réinitialisation'
                      : 'Se connecter'}
              </button>

              {!isBootstrap && resetMode && (
                <button
                  type="button"
                  onClick={() => {
                    setResetMode(false);
                    setAuthError(null);
                    setAuthNotice(null);
                  }}
                  className="w-full text-center text-xs font-medium text-[#9FB3D1] hover:text-white"
                >
                  Retour à la connexion
                </button>
              )}
            </form>

            <p className="mt-5 text-[11px] leading-relaxed text-[#9FB3D1]/80">
              {isBootstrap
                ? 'Cette étape se verrouille définitivement dès la création du premier administrateur. Aucun identifiant n’est codé en dur dans l’interface.'
                : 'Le jeton de session est conservé uniquement en mémoire vive (jamais dans localStorage).'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const isAdmin = isAdminPanelAuthorized(user);
  const canUsePortal = isAdmin || isTeacherAccount(user);
  if (!canUsePortal) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-white/[0.12] bg-[#0B2348] p-6 text-center shadow-xl">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/15 text-red-300">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-bold text-white">Accès non autorisé</h1>
          <p className="mt-2 text-xs leading-relaxed text-[#9FB3D1]">
            Ce compte ne dispose pas des autorisations nécessaires pour accéder à ce panneau.
          </p>
          <button
            type="button"
            onClick={onBackToChat}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#FFD700] px-5 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Retour à l’assistant étudiant</span>
          </button>
        </div>
      </div>
    );
  }
  const activeDomains = domains.filter((d) => d.active !== false);
  const tabs: Array<{ id: TeacherTab; label: string; icon: typeof LayoutDashboard; adminOnly?: boolean }> = [
    { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
    { id: 'teach', label: 'Enseigner', icon: BookPlus },
    { id: 'validation', label: isAdmin ? 'Validation' : 'Mes fiches', icon: CheckSquare },
    { id: 'formulas', label: 'Formules', icon: Sigma },
    { id: 'documents', label: 'Apprentissage documentaire', icon: FileUp },
    { id: 'exams', label: 'Examens', icon: Award },
    { id: 'classes', label: 'Mes classes', icon: GraduationCap },
    { id: 'requests', label: 'Demandes', icon: HelpCircle },
    { id: 'school_admin', label: 'Administration scolaire', icon: Building2, adminOnly: true },
    { id: 'teachers', label: 'Enseignants', icon: Users, adminOnly: true },
    { id: 'brain', label: 'Cerveau IA', icon: Activity, adminOnly: true },
    { id: 'audit', label: 'Historique', icon: History, adminOnly: true },
  ];

  const visibleTabs = tabs.filter((t) => !t.adminOnly || isAdmin);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#061735]">
      {/* Sub-header */}
      <div className="shrink-0 border-b border-white/[0.08] bg-[#081C3F] px-3 py-2.5 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToChat}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9FB3D1] hover:bg-[#0B2348] hover:text-white"
              aria-label="Retour au chat"
            >
              <ArrowLeft className="h-4.5 w-4.5" />
            </button>
            <div>
              <div className="text-sm font-semibold text-white">
                {isAdmin ? 'Panneau d’administration' : 'Panneau des enseignants'}
              </div>
              <div className="text-[11px] text-[#9FB3D1]">
                {user.fullName} ·{' '}
                <span className="text-[#FFD700]">
                  {isAdmin ? 'Administrateur principal' : 'Enseignant'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.12] bg-[#0B2348] px-3 text-xs text-[#C3D1E6] hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Déconnexion</span>
          </button>
        </div>

        {/* Navigation tabs (Android horizontal scroll friendly) */}
        <nav
          aria-label="Navigation du panneau enseignants"
          className="scrollbar-navy mx-auto mt-2.5 flex max-w-6xl gap-1.5 overflow-x-auto pb-1"
        >
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#FFD700] text-[#061735]'
                    : 'bg-[#0B2348]/70 text-[#C3D1E6] hover:bg-[#0B2348] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Main scrollable content */}
      <div className="scrollbar-navy flex-1 overflow-y-auto px-3 py-5 sm:px-6 sm:py-6">
        <div className="mx-auto max-w-6xl space-y-4 pb-10">
          {notice && (
            <div
              role="status"
              className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200"
            >
              {notice}
            </div>
          )}

          {activeTab === 'dashboard' && (
            <TeacherDashboard onNavigateTab={(t) => setActiveTab(t as TeacherTab)} />
          )}

          {activeTab === 'teach' && (
            <TeachKnowledgeForm
              domains={activeDomains}
              prefill={prefill}
              onClearPrefill={() => setPrefill(null)}
              onSaved={(msg) => {
                showNotice(msg);
                setActiveTab('validation');
              }}
            />
          )}

          {activeTab === 'validation' && (
            <ValidationQueue
              user={user}
              onEditItem={handleEditKnowledgeItem}
              onNotice={showNotice}
            />
          )}

          {activeTab === 'formulas' && (
            <FormulasManager user={user} domains={activeDomains} onNotice={showNotice} />
          )}

          {activeTab === 'documents' && (
            <DocumentImportView
              user={user}
              domains={activeDomains}
              onConvertConceptToDraft={handleOpenDraftPrefill}
              onNotice={showNotice}
            />
          )}

          {activeTab === 'exams' && (
            <TeacherExamsView
              user={user}
              domains={activeDomains}
              onNotice={showNotice}
            />
          )}

          {activeTab === 'classes' && (
            <TeacherClassesView user={user} onNotice={showNotice} />
          )}

          {activeTab === 'requests' && (
            <LearningRequestsView
              onConvertToDraft={handleOpenDraftPrefill}
              onNotice={showNotice}
            />
          )}

          {activeTab === 'school_admin' && isAdmin && (
            <SchoolAdminView domains={domains} onNotice={showNotice} />
          )}

          {activeTab === 'teachers' && isAdmin && (
            <TeachersAdminView
              domains={domains}
              onDomainsChanged={() => void loadDomains(true)}
              onNotice={showNotice}
            />
          )}

          {activeTab === 'brain' && isAdmin && (
            <BrainDiagnosticsView onNotice={showNotice} />
          )}

          {activeTab === 'audit' && isAdmin && <AuditHistoryView />}
        </div>
      </div>
    </div>
  );
}
