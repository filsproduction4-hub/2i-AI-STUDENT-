import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  KeyRound,
  Layers,
  Megaphone,
  Send,
  Users,
} from 'lucide-react';
import { learningClient } from '../../services/learningClient';
import { classClient } from '../../services/classClient';
import type {
  AnnouncementCategory,
  OpenClassSummary,
  PageId,
  StudentMyClassPayload,
  TeacherUser,
} from '../../types';
import { StudentAuthBanner } from '../learn/StudentAuthBanner';

export type StudentClassTab =
  | 'my_class'
  | 'my_groups'
  | 'my_teachers'
  | 'my_announcements'
  | 'my_progression';

interface StudentClassHubViewProps {
  activeTab: StudentClassTab;
  onSelectTab: (tab: PageId) => void;
  onBackToChat: () => void;
}

const TABS: Array<{ id: StudentClassTab; label: string; icon: typeof GraduationCap }> = [
  { id: 'my_class', label: 'Ma classe', icon: GraduationCap },
  { id: 'my_groups', label: 'Mes groupes', icon: Layers },
  { id: 'my_teachers', label: 'Mes enseignants', icon: Users },
  { id: 'my_announcements', label: 'Annonces', icon: Megaphone },
  { id: 'my_progression', label: 'Ma progression', icon: BarChart3 },
];

const CATEGORY_LABELS: Record<AnnouncementCategory, string> = {
  cours: 'Cours',
  evaluation: 'Évaluation',
  programme: 'Programme',
  consigne: 'Consigne',
  rappel: 'Rappel',
};

const ENROLLMENT_LABELS: Record<string, string> = {
  admin: 'Inscription administrative',
  invite_code: 'Code d’invitation',
  join_request: 'Demande validée',
};

function formatDateFr(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function StudentClassHubView({
  activeTab,
  onSelectTab,
  onBackToChat,
}: StudentClassHubViewProps) {
  const [currentUser, setCurrentUser] = useState<TeacherUser | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [data, setData] = useState<StudentMyClassPayload | null>(null);
  const [openClasses, setOpenClasses] = useState<OpenClassSummary[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [joiningByCode, setJoiningByCode] = useState(false);
  const [requestingClassId, setRequestingClassId] = useState<string | null>(null);
  const [showJoinPanel, setShowJoinPanel] = useState(false);

  const loadStudentWorkspace = useCallback(async () => {
    setLoadingData(true);
    setError(null);
    try {
      const [myClassPayload, discoverRes] = await Promise.all([
        classClient.getMyClass(),
        classClient.discoverClasses(),
      ]);
      setData(myClassPayload);
      setOpenClasses(discoverRes.classes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger ton espace classe.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      setLoadingAuth(true);
      try {
        const me = await learningClient.getMe();
        if (!cancelled) {
          setCurrentUser(me);
        }
      } catch {
        if (!cancelled) setCurrentUser(null);
      } finally {
        if (!cancelled) setLoadingAuth(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (currentUser) {
      void loadStudentWorkspace();
    } else {
      setData(null);
      setOpenClasses([]);
    }
  }, [currentUser, loadStudentWorkspace]);

  const handleJoinByCode = async (e: FormEvent) => {
    e.preventDefault();
    const code = inviteCodeInput.trim();
    if (!code) return;
    setError(null);
    setNotice(null);
    setJoiningByCode(true);
    try {
      const res = await classClient.joinByCode(code);
      setInviteCodeInput('');
      setShowJoinPanel(false);
      setNotice(
        res.alreadyMember
          ? `Tu es déjà inscrit dans la classe « ${res.className} ».`
          : `Bienvenue dans « ${res.className} »${res.groupName ? ` (${res.groupName})` : ''} !`,
      );
      await loadStudentWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code d’invitation invalide.');
    } finally {
      setJoiningByCode(false);
    }
  };

  const handleRequestJoin = async (classId: string, className: string) => {
    setError(null);
    setNotice(null);
    setRequestingClassId(classId);
    try {
      await classClient.requestJoinClass(classId);
      setNotice(`Demande d’intégration envoyée pour « ${className} ».`);
      await loadStudentWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’envoyer la demande.');
    } finally {
      setRequestingClassId(null);
    }
  };

  const classes = data?.classes ?? [];
  const allGroups = classes.flatMap((c) =>
    c.groups.map((g) => ({ ...g, className: c.name, studyLevel: c.studyLevel })),
  );
  const allTeachers = classes.flatMap((c) =>
    c.teachers.map((t) => ({ ...t, className: c.name, classId: c.id })),
  );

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
              <h1 className="text-sm font-semibold text-white">Ma classe</h1>
              <p className="text-[11px] text-[#9FB3D1]">
                Classes, groupes d’étude, enseignants, annonces et suivi individuel
              </p>
            </div>
          </div>

          {currentUser && (
            <button
              type="button"
              onClick={() => setShowJoinPanel((v) => !v)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#FFD700]/40 bg-[#FFD700]/10 px-3 text-xs font-medium text-[#FFD700] transition-colors hover:bg-[#FFD700]/20"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className="whitespace-nowrap">Rejoindre une classe</span>
            </button>
          )}
        </div>

        {/* Sub-navigation tabs */}
        <nav
          aria-label="Navigation Ma classe"
          className="scrollbar-navy mx-auto mt-2.5 flex max-w-6xl gap-1.5 overflow-x-auto pb-1"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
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
        <div className="mx-auto max-w-6xl space-y-5 pb-12">
          {!loadingAuth && (
            <StudentAuthBanner
              currentUser={currentUser}
              onAuthChange={(u) => setCurrentUser(u)}
            />
          )}

          {notice && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-xs text-red-200"
            >
              {error}
            </div>
          )}

          {currentUser && (showJoinPanel || classes.length === 0) && !loadingData && (
            <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Rejoindre une classe ou un groupe
                  </h2>
                  <p className="mt-0.5 text-xs text-[#9FB3D1]">
                    Utilise un code d’invitation transmis par ton enseignant ou envoie une demande d’intégration.
                  </p>
                </div>
                {classes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowJoinPanel(false)}
                    className="text-xs text-[#9FB3D1] hover:text-white"
                  >
                    Fermer
                  </button>
                )}
              </div>

              <form
                onSubmit={(e) => void handleJoinByCode(e)}
                className="flex flex-col gap-2.5 sm:flex-row"
              >
                <input
                  type="text"
                  value={inviteCodeInput}
                  onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                  placeholder="Code d’invitation (ex. : 2I-AB12-CD34)"
                  aria-label="Code d’invitation"
                  className="min-h-[44px] flex-1 rounded-xl border border-white/[0.14] bg-[#061735] px-3.5 text-sm uppercase tracking-wider text-white placeholder:normal-case placeholder:tracking-normal placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={joiningByCode || !inviteCodeInput.trim()}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#FFD700] px-5 text-xs font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] disabled:opacity-50"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>{joiningByCode ? 'Validation...' : 'Rejoindre avec le code'}</span>
                </button>
              </form>

              {openClasses.length > 0 && (
                <div className="space-y-2 border-t border-white/[0.08] pt-4">
                  <div className="text-xs font-semibold text-[#FFD700]">
                    Classes ouvertes aux demandes d’intégration
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {openClasses.map((oc) => (
                      <div
                        key={oc.id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#061735]/70 p-3.5"
                      >
                        <div>
                          <div className="text-sm font-semibold text-white">{oc.name}</div>
                          <div className="mt-0.5 text-[11px] text-[#9FB3D1]">
                            {oc.studyLevel} · {oc.academicYearName}
                          </div>
                          {oc.description && (
                            <p className="mt-1.5 text-xs text-[#C3D1E6]/90 line-clamp-2">
                              {oc.description}
                            </p>
                          )}
                          {oc.domainNames.length > 0 && (
                            <div className="mt-2 text-[11px] text-[#9FB3D1]">
                              Domaines : {oc.domainNames.join(' · ')}
                            </div>
                          )}
                        </div>
                        <div className="flex justify-end">
                          {oc.alreadyEnrolled ? (
                            <span className="text-xs font-medium text-emerald-300">
                              Déjà inscrit
                            </span>
                          ) : oc.pendingRequest ? (
                            <span className="text-xs font-medium text-[#FFD700]">
                              Demande en attente de validation
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={requestingClassId === oc.id}
                              onClick={() => void handleRequestJoin(oc.id, oc.name)}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.15] px-3 text-xs font-medium text-white hover:border-[#FFD700]/60 hover:text-[#FFD700] disabled:opacity-50"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>
                                {requestingClassId === oc.id
                                  ? 'Envoi...'
                                  : 'Demander à rejoindre'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {currentUser && loadingData && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/60 p-8 text-center text-xs text-[#9FB3D1]">
              Chargement de tes classes et de ton suivi pédagogique...
            </div>
          )}

          {/* TAB 1: MA CLASSE */}
          {currentUser && !loadingData && activeTab === 'my_class' && (
            <div className="space-y-5">
              {classes.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/60 p-6 text-center text-xs text-[#9FB3D1]">
                  Tu n’es encore inscrit dans aucune classe. Saisis un code d’invitation ou envoie une demande ci-dessus.
                </div>
              ) : (
                classes.map((cls) => (
                  <section
                    key={cls.id}
                    className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-bold text-white">{cls.name}</h2>
                          <span className="text-xs font-medium text-[#FFD700]">
                            {cls.status === 'archived' ? 'Archivée' : 'Active'}
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-[#9FB3D1]">
                          {cls.studyLevel} · Année {cls.academicYear?.name ?? '—'} ·{' '}
                          {ENROLLMENT_LABELS[cls.enrollmentMethod] ?? cls.enrollmentMethod} · Inscrit le{' '}
                          {formatDateFr(cls.joinedAt)}
                        </div>
                        {cls.description && (
                          <p className="mt-2 text-xs leading-relaxed text-[#C3D1E6]">
                            {cls.description}
                          </p>
                        )}
                      </div>

                      <div className="text-right tabular-nums">
                        <div className="text-xs text-[#9FB3D1]">Progression</div>
                        <div className="text-xl font-bold text-[#FFD700]">
                          {cls.progress.progressionPct}%
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div className="rounded-xl border border-white/[0.08] bg-[#061735]/60 p-3.5">
                        <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#FFD700]">
                          <BookOpen className="h-3.5 w-3.5" />
                          <span>Domaines étudiés</span>
                        </div>
                        {cls.domains.length === 0 ? (
                          <p className="text-xs text-[#9FB3D1]">Aucun domaine associé.</p>
                        ) : (
                          <ul className="space-y-1.5 text-xs text-[#C3D1E6]">
                            {cls.domains.map((d) => (
                              <li key={d.id}>
                                <span className="font-medium text-white">{d.name}</span>
                                {d.description && (
                                  <span className="text-[#9FB3D1]"> — {d.description}</span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="rounded-xl border border-white/[0.08] bg-[#061735]/60 p-3.5">
                        <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#FFD700]">
                          <Layers className="h-3.5 w-3.5" />
                          <span>Mes groupes dans cette classe</span>
                        </div>
                        {cls.groups.length === 0 ? (
                          <p className="text-xs text-[#9FB3D1]">
                            Tu es inscrit à la classe générale (aucun sous-groupe assigné).
                          </p>
                        ) : (
                          <ul className="space-y-1.5 text-xs text-[#C3D1E6]">
                            {cls.groups.map((g) => (
                              <li key={g.id}>
                                <span className="font-medium text-white">{g.name}</span>
                                {g.description && (
                                  <span className="text-[#9FB3D1]"> — {g.description}</span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </section>
                ))
              )}

              {/* Scheduled class exams + Suggested exercises */}
              {data && (data.scheduledExams.length > 0 || data.suggestedExercises.length > 0) && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                        <Award className="h-4 w-4 text-[#FFD700]" />
                        <span>Examens programmés</span>
                      </h3>
                      <button
                        type="button"
                        onClick={() => onSelectTab('exam_official')}
                        className="text-xs font-medium text-[#FFD700] hover:underline"
                      >
                        Ouvrir les examens
                      </button>
                    </div>
                    {data.scheduledExams.length === 0 ? (
                      <p className="text-xs text-[#9FB3D1]">
                        Aucun examen officiel programmé pour ta classe pour le moment.
                      </p>
                    ) : (
                      <ul className="space-y-2.5">
                        {data.scheduledExams.map((ex) => (
                          <li
                            key={ex.id}
                            className="rounded-xl border border-white/[0.08] bg-[#061735]/70 p-3 text-xs"
                          >
                            <div className="font-semibold text-white">{ex.title}</div>
                            <div className="mt-1 text-[#9FB3D1] tabular-nums">
                              {ex.domainName}
                              {ex.className ? ` · ${ex.className}` : ''}
                              {ex.groupName ? ` (${ex.groupName})` : ''} · {ex.questionCount} questions ·{' '}
                              {ex.durationMinutes ? `${ex.durationMinutes} min` : 'Temps libre'}
                            </div>
                            <div className="mt-1 text-[11px] text-[#FFD700]">
                              Statut :{' '}
                              {ex.effectiveStatus === 'open'
                                ? 'Ouvert'
                                : ex.effectiveStatus === 'upcoming'
                                  ? `Planifié (${formatDateFr(ex.startAt)})`
                                  : 'Clôturé'}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                        <ClipboardList className="h-4 w-4 text-[#FFD700]" />
                        <span>Exercices suggérés pour ta classe</span>
                      </h3>
                      <button
                        type="button"
                        onClick={() => onSelectTab('exercises')}
                        className="text-xs font-medium text-[#FFD700] hover:underline"
                      >
                        S’exercer
                      </button>
                    </div>
                    {data.suggestedExercises.length === 0 ? (
                      <p className="text-xs text-[#9FB3D1]">
                        Aucun exercice publié disponible dans tes domaines de classe.
                      </p>
                    ) : (
                      <ul className="space-y-2.5">
                        {data.suggestedExercises.map((se) => (
                          <li
                            key={se.knowledgeId}
                            className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#061735]/70 p-3 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-white">{se.title}</div>
                              <div className="mt-0.5 text-[#9FB3D1]">
                                {se.domainName} · {se.chapter} · {se.exercisesCount} exercice(s)
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onSelectTab('exercises')}
                              className="shrink-0 rounded-lg border border-white/[0.14] px-2.5 py-1 text-[11px] font-medium text-white hover:border-[#FFD700]/60 hover:text-[#FFD700]"
                            >
                              Pratiquer
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: MES GROUPES */}
          {currentUser && !loadingData && activeTab === 'my_groups' && (
            <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5">
              <h2 className="mb-3 text-sm font-semibold text-white">Mes groupes d’étude</h2>
              {allGroups.length === 0 ? (
                <p className="text-xs text-[#9FB3D1]">
                  Tu n’appartiens à aucun sous-groupe particulier pour l’instant.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {allGroups.map((g) => (
                    <div
                      key={g.id}
                      className="rounded-xl border border-white/[0.08] bg-[#061735]/70 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">{g.name}</span>
                        <span className="text-xs text-[#FFD700]">
                          {g.status === 'archived' ? 'Archivé' : 'Actif'}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-[#9FB3D1]">
                        {g.className} · {g.studyLevel}
                      </div>
                      {g.description && (
                        <p className="mt-2 text-xs text-[#C3D1E6]">{g.description}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* TAB 3: MES ENSEIGNANTS */}
          {currentUser && !loadingData && activeTab === 'my_teachers' && (
            <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5">
              <h2 className="mb-3 text-sm font-semibold text-white">Mes enseignants</h2>
              {allTeachers.length === 0 ? (
                <p className="text-xs text-[#9FB3D1]">
                  Aucun enseignant n’est encore affecté à tes classes ou groupes.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {allTeachers.map((t, idx) => (
                    <div
                      key={`${t.classId}-${t.teacherId}-${idx}`}
                      className="rounded-xl border border-white/[0.08] bg-[#061735]/70 p-4"
                    >
                      <div className="text-sm font-semibold text-white">{t.fullName}</div>
                      <div className="mt-1 text-xs text-[#FFD700]">
                        {t.className} · {t.groupNames.join(', ')}
                      </div>
                      <div className="mt-1.5 text-xs text-[#9FB3D1]">
                        Domaines : {t.domainNames.join(' · ')}
                      </div>
                      {t.bio && <p className="mt-2 text-xs text-[#C3D1E6]">{t.bio}</p>}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* TAB 4: ANNONCES */}
          {currentUser && !loadingData && activeTab === 'my_announcements' && (
            <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Annonces de mes classes</h2>
              {!data || data.announcements.length === 0 ? (
                <p className="text-xs text-[#9FB3D1]">
                  Aucune annonce publiée pour tes classes ou groupes pour le moment.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.announcements.map((ann) => (
                    <article
                      key={ann.id}
                      className="rounded-xl border border-white/[0.08] bg-[#061735]/75 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-white">{ann.title}</h3>
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#9FB3D1]">
                          <Calendar className="h-3 w-3" />
                          {formatDateFr(ann.publishedAt)}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] font-medium text-[#FFD700]">
                        {CATEGORY_LABELS[ann.category] ?? ann.category} · {ann.className ?? 'Classe'} ·{' '}
                        {ann.authorName}
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-[#C3D1E6]">
                        {ann.content}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* TAB 5: MA PROGRESSION */}
          {currentUser && !loadingData && activeTab === 'my_progression' && data && (
            <div className="space-y-5">
              <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-white/[0.08] bg-[#0B2348] p-4 tabular-nums">
                  <div className="text-xs text-[#9FB3D1]">Révisions</div>
                  <div className="mt-1 text-2xl font-bold text-white">
                    {data.learningStats.revisionsCount}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0B2348] p-4 tabular-nums">
                  <div className="text-xs text-[#9FB3D1]">Exercices faits</div>
                  <div className="mt-1 text-2xl font-bold text-white">
                    {data.learningStats.exercisesCount}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0B2348] p-4 tabular-nums">
                  <div className="text-xs text-[#9FB3D1]">Taux de réussite</div>
                  <div className="mt-1 text-2xl font-bold text-[#FFD700]">
                    {data.learningStats.successRate}%
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0B2348] p-4 tabular-nums">
                  <div className="text-xs text-[#9FB3D1]">Examens terminés</div>
                  <div className="mt-1 text-2xl font-bold text-white">
                    {data.recentExamResults.length}
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">Mes résultats d’examens récents</h2>
                  <button
                    type="button"
                    onClick={() => onSelectTab('exam_results')}
                    className="text-xs font-medium text-[#FFD700] hover:underline"
                  >
                    Voir tous mes résultats
                  </button>
                </div>
                {data.recentExamResults.length === 0 ? (
                  <p className="text-xs text-[#9FB3D1]">
                    Tu n’as encore soumis aucun examen.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {data.recentExamResults.map((res) => (
                      <div
                        key={res.attemptId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#061735]/70 px-3.5 py-2.5 text-xs tabular-nums"
                      >
                        <div>
                          <div className="font-semibold text-white">{res.examTitle}</div>
                          <div className="text-[#9FB3D1]">
                            {res.domainName} · {res.mode === 'official' ? 'Officiel' : 'Personnel'} ·{' '}
                            {formatDateFr(res.submittedAt)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-[#FFD700]">{res.percentage}%</div>
                          <div className="text-[11px] text-[#9FB3D1]">
                            {res.scoreEarned} / {res.scoreMax} pts
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
