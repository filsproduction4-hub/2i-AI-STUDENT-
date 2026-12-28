import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BarChart3,
  Check,
  Download,
  GraduationCap,
  KeyRound,
  Layers,
  Megaphone,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { classClient } from '../../services/classClient';
import { intelligenceClient } from '../../services/intelligenceClient';
import type {
  AnnouncementCategory,
  TeacherClassDetailPayload,
  TeacherClassSummary,
  TeacherUser,
} from '../../types';

interface TeacherClassesViewProps {
  user: TeacherUser;
  onNotice: (msg: string) => void;
}

type TeacherClassSubTab = 'overview' | 'groups' | 'students' | 'announcements' | 'analytics';

const SUB_TABS: Array<{ id: TeacherClassSubTab; label: string; icon: typeof GraduationCap }> = [
  { id: 'overview', label: 'Mes classes', icon: GraduationCap },
  { id: 'groups', label: 'Mes groupes', icon: Layers },
  { id: 'students', label: 'Mes étudiants', icon: Users },
  { id: 'announcements', label: 'Annonces', icon: Megaphone },
  { id: 'analytics', label: 'Suivi pédagogique', icon: BarChart3 },
];

const ANN_CATEGORIES: Array<{ id: AnnouncementCategory; label: string }> = [
  { id: 'cours', label: 'Cours' },
  { id: 'evaluation', label: 'Évaluation' },
  { id: 'programme', label: 'Programme' },
  { id: 'consigne', label: 'Consigne' },
  { id: 'rappel', label: 'Rappel' },
];

const inputCls =
  'min-h-[42px] w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3 text-xs text-white placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none';

function formatDateFr(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function TeacherClassesView({ user, onNotice }: TeacherClassesViewProps) {
  const [classes, setClasses] = useState<TeacherClassSummary[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [detail, setDetail] = useState<TeacherClassDetailPayload | null>(null);
  const [subTab, setSubTab] = useState<TeacherClassSubTab>('overview');
  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Invite code form
  const [invGroupId, setInvGroupId] = useState<string>('');
  const [invMaxUses, setInvMaxUses] = useState<string>('');
  const [invExpiresAt, setInvExpiresAt] = useState<string>('');
  const [creatingCode, setCreatingCode] = useState(false);

  // Announcement composer
  const [annTitle, setAnnTitle] = useState('');
  const [annCategory, setAnnCategory] = useState<AnnouncementCategory>('cours');
  const [annGroupIds, setAnnGroupIds] = useState<string[]>([]);
  const [annExpiresAt, setAnnExpiresAt] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [publishingAnn, setPublishingAnn] = useState(false);

  // Group member adder
  const [groupAddStudentMap, setGroupAddStudentMap] = useState<Record<string, string>>({});

  const loadClasses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await classClient.getTeacherClasses();
      setClasses(res.classes);
      setSelectedClassId((prev) => {
        if (prev && res.classes.some((c) => c.id === prev)) return prev;
        return res.classes[0]?.id ?? '';
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger tes classes.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadClassDetail = useCallback(async (classId: string) => {
    if (!classId) {
      setDetail(null);
      return;
    }
    setLoadingDetail(true);
    setError(null);
    try {
      const payload = await classClient.getTeacherClassDetail(classId);
      setDetail(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger le détail de la classe.');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    if (selectedClassId) {
      void loadClassDetail(selectedClassId);
    }
  }, [selectedClassId, loadClassDetail]);

  const handleCreateInviteCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedClassId) return;
    setCreatingCode(true);
    setError(null);
    try {
      const res = await classClient.createInviteCode(selectedClassId, {
        groupId: invGroupId || undefined,
        maxUses: invMaxUses.trim() ? Number(invMaxUses) : null,
        expiresAt: invExpiresAt ? new Date(invExpiresAt).toISOString() : undefined,
      });
      setInvMaxUses('');
      setInvExpiresAt('');
      onNotice(`Code d’invitation créé : ${res.inviteCode.code}`);
      await loadClassDetail(selectedClassId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création du code impossible.');
    } finally {
      setCreatingCode(false);
    }
  };

  const handleToggleCode = async (codeId: string, nextActive: boolean) => {
    try {
      await classClient.toggleInviteCode(codeId, nextActive);
      onNotice(nextActive ? 'Code réactivé.' : 'Code désactivé.');
      await loadClassDetail(selectedClassId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour du code impossible.');
    }
  };

  const handleReviewJoinRequest = async (reqId: string, decision: 'approve' | 'reject') => {
    if (!selectedClassId) return;
    try {
      await classClient.reviewJoinRequest(selectedClassId, reqId, decision);
      onNotice(decision === 'approve' ? 'Étudiant intégré à la classe.' : 'Demande refusée.');
      await loadClassDetail(selectedClassId);
      await loadClasses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de traiter cette demande.');
    }
  };

  const handlePublishAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedClassId || !annTitle.trim() || !annContent.trim()) return;
    setPublishingAnn(true);
    setError(null);
    try {
      await classClient.publishAnnouncement(selectedClassId, {
        title: annTitle.trim(),
        content: annContent.trim(),
        category: annCategory,
        groupIds: annGroupIds,
        expiresAt: annExpiresAt ? new Date(annExpiresAt).toISOString() : undefined,
      });
      setAnnTitle('');
      setAnnContent('');
      setAnnGroupIds([]);
      setAnnExpiresAt('');
      onNotice('Annonce publiée auprès des étudiants ciblés.');
      await loadClassDetail(selectedClassId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publication impossible.');
    } finally {
      setPublishingAnn(false);
    }
  };

  const handleDeleteAnnouncement = async (annId: string) => {
    try {
      await classClient.deleteAnnouncement(annId);
      onNotice('Annonce supprimée.');
      await loadClassDetail(selectedClassId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    }
  };

  const handleAddStudentToGroup = async (groupId: string) => {
    const studentId = groupAddStudentMap[groupId];
    if (!selectedClassId || !studentId) return;
    try {
      await classClient.addTeacherGroupMember(selectedClassId, groupId, studentId);
      setGroupAddStudentMap((prev) => ({ ...prev, [groupId]: '' }));
      onNotice('Étudiant ajouté au groupe.');
      await loadClassDetail(selectedClassId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’ajouter cet étudiant au groupe.');
    }
  };

  const handleRemoveStudentFromGroup = async (groupId: string, studentId: string) => {
    if (!selectedClassId) return;
    try {
      await classClient.removeTeacherGroupMember(selectedClassId, groupId, studentId);
      onNotice('Étudiant retiré du groupe.');
      await loadClassDetail(selectedClassId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de retirer cet étudiant.');
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/60 p-6 text-center text-xs text-[#9FB3D1]">
        Chargement de tes classes...
      </div>
    );
  }

  if (classes.length === 0) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-6 text-center space-y-2">
        <GraduationCap className="mx-auto h-7 w-7 text-[#FFD700]/80" />
        <h2 className="text-sm font-semibold text-white">Aucune classe attribuée</h2>
        <p className="text-xs text-[#9FB3D1]">
          {user.role === 'admin_principal'
            ? 'Aucune classe n’est encore créée. Rends-toi dans l’onglet « Administration scolaire » pour créer ta première classe.'
            : 'L’administrateur principal doit d’abord t’affecter à une classe pour que tu puisses gérer ses groupes, étudiants et annonces.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Class picker + sub-navigation */}
      <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-white">Mes classes &amp; groupes</h2>
            <p className="text-xs text-[#9FB3D1]">
              Gestion des inscriptions, codes d’invitation, annonces ciblées et suivi collectif
            </p>
          </div>
          <div className="w-full sm:w-72">
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              aria-label="Sélectionner une classe"
              className={inputCls}
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.studyLevel} · {c.studentsCount} étud.)
                  {c.status === 'archived' ? ' [Archivée]' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <nav className="scrollbar-navy flex gap-1.5 overflow-x-auto pb-1">
          {SUB_TABS.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#FFD700] text-[#061735]'
                    : 'bg-[#061735]/70 text-[#C3D1E6] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="whitespace-nowrap">{t.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/35 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          {error}
        </div>
      )}

      {loadingDetail || !detail ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/60 p-6 text-center text-xs text-[#9FB3D1]">
          Chargement des données de la classe...
        </div>
      ) : (
        <>
          {/* SUBTAB 1: MES CLASSES */}
          {subTab === 'overview' && (
            <div className="space-y-5">
              <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-white">{detail.classroom.name}</h3>
                    <div className="mt-1 text-xs text-[#9FB3D1]">
                      {detail.classroom.studyLevel} · Année {detail.classroom.academicYearName} ·{' '}
                      {detail.classroom.status === 'archived' ? 'Archivée' : 'Active'}
                    </div>
                    {detail.classroom.description && (
                      <p className="mt-2 text-xs text-[#C3D1E6]">{detail.classroom.description}</p>
                    )}
                    <div className="mt-2 text-xs text-[#FFD700]">
                      Domaines : {detail.classroom.domainNames.join(' · ') || 'Aucun'}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                       onClick={() => void intelligenceClient.downloadClassCollectiveReportCsv(detail.classroom.id, detail.classroom.name)}
                       className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#FFD700]/50 bg-[#061735] px-3 text-xs font-semibold text-[#FFD700] hover:bg-[#FFD700]/10"
                     >
                       <Download className="h-3.5 w-3.5" />
                       <span>Rapport Pédagogique (CSV)</span>
                     </button>
                     <button
                       type="button"
                       onClick={() => void classClient.downloadClassExport(detail.classroom.id, 'csv')}
                       className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/[0.14] px-3 text-xs text-white hover:border-[#FFD700]/50"
                     >
                       <Download className="h-3.5 w-3.5 text-[#FFD700]" />
                       <span>Export CSV</span>
                     </button>
                     <button
                       type="button"
                       onClick={() => void classClient.downloadClassExport(detail.classroom.id, 'json')}
                       className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/[0.14] px-3 text-xs text-white hover:border-[#FFD700]/50"
                     >
                       <Download className="h-3.5 w-3.5 text-[#FFD700]" />
                       <span>Export JSON</span>
                     </button>
                  </div>
                </div>
              </section>

              {/* Pending Join Requests */}
              {detail.joinRequests.length > 0 && (
                <section className="rounded-2xl border border-[#FFD700]/30 bg-[#0B2348] p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-[#FFD700]">
                    Demandes d’intégration en attente ({detail.joinRequests.length})
                  </h3>
                  <div className="space-y-2">
                    {detail.joinRequests.map((jr) => (
                      <div
                        key={jr.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#061735] p-3 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-white">{jr.studentName}</div>
                          <div className="text-[#9FB3D1]">
                            {jr.studentEmail} · Demandé le {formatDateFr(jr.createdAt)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleReviewJoinRequest(jr.id, 'approve')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-3 py-1.5 font-semibold text-emerald-300 hover:bg-emerald-500/30"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Approuver</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReviewJoinRequest(jr.id, 'reject')}
                            className="inline-flex items-center gap-1 rounded-lg bg-red-500/20 px-3 py-1.5 font-semibold text-red-200 hover:bg-red-500/30"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>Refuser</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Invite Codes Generator & List */}
              <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-[#FFD700]" />
                  <h3 className="text-sm font-semibold text-white">Codes d’invitation</h3>
                </div>

                <form
                  onSubmit={(e) => void handleCreateInviteCode(e)}
                  className="grid grid-cols-1 gap-3 sm:grid-cols-4"
                >
                  <select
                    value={invGroupId}
                    onChange={(e) => setInvGroupId(e.target.value)}
                    aria-label="Groupe cible du code"
                    className={inputCls}
                  >
                    <option value="">Toute la classe</option>
                    {detail.groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        Groupe : {g.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={invMaxUses}
                    onChange={(e) => setInvMaxUses(e.target.value)}
                    placeholder="Nb max d’utilisations (optionnel)"
                    className={inputCls}
                  />
                  <input
                    type="datetime-local"
                    value={invExpiresAt}
                    onChange={(e) => setInvExpiresAt(e.target.value)}
                    aria-label="Date d’expiration du code"
                    className={inputCls}
                  />
                  <button
                    type="submit"
                    disabled={creatingCode}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#FFD700] px-4 text-xs font-bold text-[#061735] hover:bg-[#FFE44D] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{creatingCode ? 'Création...' : 'Générer un code'}</span>
                  </button>
                </form>

                {detail.inviteCodes.length === 0 ? (
                  <p className="text-xs text-[#9FB3D1]">
                    Aucun code d’invitation généré pour cette classe.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {detail.inviteCodes.map((ic) => {
                      const grpName = ic.groupId
                        ? detail.groups.find((g) => g.id === ic.groupId)?.name
                        : undefined;
                      const expired = ic.expiresAt ? new Date(ic.expiresAt).getTime() <= Date.now() : false;
                      return (
                        <div
                          key={ic.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#061735]/80 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <div className="font-mono text-sm font-bold tracking-wider text-[#FFD700]">
                              {ic.code}
                            </div>
                            <div className="mt-0.5 text-[#9FB3D1] tabular-nums">
                              Cible : {grpName ? `Groupe ${grpName}` : 'Classe complète'} · Utilisations :{' '}
                              {ic.usesCount}
                              {ic.maxUses ? `/${ic.maxUses}` : ''} ·{' '}
                              {ic.expiresAt ? `Expire le ${formatDateFr(ic.expiresAt)}` : 'Sans expiration'} ·{' '}
                              <span className={ic.active && !expired ? 'text-emerald-300' : 'text-red-300'}>
                                {!ic.active ? 'Désactivé' : expired ? 'Expiré' : 'Actif'}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleToggleCode(ic.id, !ic.active)}
                            className="rounded-lg border border-white/[0.14] px-3 py-1.5 text-xs font-medium text-white hover:border-[#FFD700]/50"
                          >
                            {ic.active ? 'Désactiver' : 'Réactiver'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* SUBTAB 2: MES GROUPES */}
          {subTab === 'groups' && (
            <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">
                Groupes de la classe ({detail.groups.length})
              </h3>
              {detail.groups.length === 0 ? (
                <p className="text-xs text-[#9FB3D1]">
                  Aucun groupe n’est rattaché à ton périmètre dans cette classe.
                </p>
              ) : (
                <div className="space-y-4">
                  {detail.groups.map((grp) => {
                    const members = detail.students.filter((s) => s.groupIds.includes(grp.id));
                    const nonMembers = detail.students.filter((s) => !s.groupIds.includes(grp.id));
                    const grpStats = detail.groupAnalytics.find((ga) => ga.scopeId === grp.id);
                    return (
                      <div
                        key={grp.id}
                        className="rounded-xl border border-white/[0.08] bg-[#061735]/75 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-white">{grp.name}</div>
                            <div className="text-xs text-[#9FB3D1] tabular-nums">
                              {members.length} étudiant(s) · Moyenne générale :{' '}
                              {grpStats?.generalAveragePct ?? '—'}% · Progression moy. :{' '}
                              {grpStats?.averageProgressionPct ?? 0}%
                            </div>
                          </div>
                        </div>

                        {nonMembers.length > 0 && (
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <select
                              value={groupAddStudentMap[grp.id] ?? ''}
                              onChange={(e) =>
                                setGroupAddStudentMap((prev) => ({
                                  ...prev,
                                  [grp.id]: e.target.value,
                                }))
                              }
                              className={inputCls}
                            >
                              <option value="">Ajouter un étudiant de la classe au groupe...</option>
                              {nonMembers.map((nm) => (
                                <option key={nm.studentId} value={nm.studentId}>
                                  {nm.fullName} ({nm.email})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!groupAddStudentMap[grp.id]}
                              onClick={() => void handleAddStudentToGroup(grp.id)}
                              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-[#FFD700] px-4 text-xs font-bold text-[#061735] disabled:opacity-50"
                            >
                              <UserPlus className="h-3.5 w-3.5" />
                              <span>Ajouter</span>
                            </button>
                          </div>
                        )}

                        {members.length > 0 && (
                          <div className="divide-y divide-white/[0.06]">
                            {members.map((m) => (
                              <div
                                key={m.studentId}
                                className="flex items-center justify-between py-2 text-xs"
                              >
                                <div>
                                  <span className="font-medium text-white">{m.fullName}</span>{' '}
                                  <span className="text-[#9FB3D1]">· {m.email}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveStudentFromGroup(grp.id, m.studentId)}
                                  className="text-red-300 hover:text-red-200"
                                >
                                  Retirer
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* SUBTAB 3: MES ÉTUDIANTS */}
          {subTab === 'students' && (
            <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">
                  Étudiants inscrits ({detail.students.length})
                </h3>
                <button
                  type="button"
                  onClick={() => void classClient.downloadClassExport(detail.classroom.id, 'csv')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/[0.14] px-3 text-xs text-white hover:border-[#FFD700]/50"
                >
                  <Download className="h-3.5 w-3.5 text-[#FFD700]" />
                  <span>Exporter CSV</span>
                </button>
              </div>

              {detail.students.length === 0 ? (
                <p className="text-xs text-[#9FB3D1]">
                  Aucun étudiant inscrit pour le moment. Partage un code d’invitation ou demande à l’administrateur d’inscrire les étudiants.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-white/[0.1] text-[#9FB3D1]">
                        <th className="py-2 pr-3 font-medium">Étudiant</th>
                        <th className="py-2 pr-3 font-medium">Groupes</th>
                        <th className="py-2 pr-3 font-medium">Révisions</th>
                        <th className="py-2 pr-3 font-medium">Exercices</th>
                        <th className="py-2 pr-3 font-medium">Examens</th>
                        <th className="py-2 pr-3 font-medium">Moyenne</th>
                        <th className="py-2 font-medium">Progression</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {detail.students.map((st) => (
                        <tr key={st.studentId}>
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold text-white">{st.fullName}</div>
                            <div className="text-[11px] text-[#9FB3D1]">{st.email}</div>
                          </td>
                          <td className="py-2.5 pr-3 text-[#C3D1E6]">
                            {st.groupNames.length > 0 ? st.groupNames.join(', ') : 'Classe'}
                          </td>
                          <td className="py-2.5 pr-3 text-white">{st.revisionsCount}</td>
                          <td className="py-2.5 pr-3 text-white">{st.exercisesCount}</td>
                          <td className="py-2.5 pr-3 text-white">{st.examAttemptsCount}</td>
                          <td className="py-2.5 pr-3 font-semibold text-[#FFD700]">
                            {st.averageScorePct !== null ? `${st.averageScorePct}%` : '—'}
                          </td>
                          <td className="py-2.5 font-semibold text-emerald-300">
                            {st.progressionPct}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* SUBTAB 4: ANNONCES */}
          {subTab === 'announcements' && (
            <div className="space-y-5">
              <form
                onSubmit={(e) => void handlePublishAnnouncement(e)}
                className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4"
              >
                <h3 className="text-sm font-semibold text-white">
                  Publier une annonce pour {detail.classroom.name}
                </h3>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] text-[#C3D1E6]">Titre</label>
                    <input
                      type="text"
                      required
                      value={annTitle}
                      onChange={(e) => setAnnTitle(e.target.value)}
                      placeholder="Ex. : Programme de révision avant l’examen"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[#C3D1E6]">Catégorie</label>
                    <select
                      value={annCategory}
                      onChange={(e) => setAnnCategory(e.target.value as AnnouncementCategory)}
                      className={inputCls}
                    >
                      {ANN_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-[#C3D1E6]">
                      Groupes ciblés (aucun coché = toute la classe)
                    </label>
                    <div className="flex flex-wrap gap-3 rounded-xl border border-white/[0.1] bg-[#061735] p-2.5 text-xs">
                      {detail.groups.length === 0 ? (
                        <span className="text-[#9FB3D1]">Toute la classe</span>
                      ) : (
                        detail.groups.map((g) => (
                          <label key={g.id} className="inline-flex items-center gap-1.5 text-white">
                            <input
                              type="checkbox"
                              checked={annGroupIds.includes(g.id)}
                              onChange={(e) =>
                                setAnnGroupIds((prev) =>
                                  e.target.checked
                                    ? [...prev, g.id]
                                    : prev.filter((id) => id !== g.id),
                                )
                              }
                            />
                            <span>{g.name}</span>
                          </label>
                        ))
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[#C3D1E6]">
                      Date d’expiration (optionnel)
                    </label>
                    <input
                      type="datetime-local"
                      value={annExpiresAt}
                      onChange={(e) => setAnnExpiresAt(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] text-[#C3D1E6]">Contenu de l’annonce</label>
                  <textarea
                    rows={3}
                    required
                    value={annContent}
                    onChange={(e) => setAnnContent(e.target.value)}
                    placeholder="Consignes pédagogiques, dates, rappels..."
                    className="w-full rounded-xl border border-white/[0.14] bg-[#061735] p-3 text-xs text-white focus:border-[#FFD700] focus:outline-none"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={publishingAnn}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FFD700] px-4 text-xs font-bold text-[#061735] hover:bg-[#FFE44D] disabled:opacity-50"
                  >
                    <Megaphone className="h-3.5 w-3.5" />
                    <span>{publishingAnn ? 'Publication...' : 'Publier l’annonce'}</span>
                  </button>
                </div>
              </form>

              <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">
                  Annonces publiées ({detail.announcements.length})
                </h3>
                {detail.announcements.length === 0 ? (
                  <p className="text-xs text-[#9FB3D1]">Aucune annonce publiée pour cette classe.</p>
                ) : (
                  <div className="space-y-2.5">
                    {detail.announcements.map((ann) => {
                      const targetLabels =
                        ann.groupIds.length === 0
                          ? 'Toute la classe'
                          : ann.groupIds
                              .map((gid) => detail.groups.find((g) => g.id === gid)?.name ?? gid)
                              .join(', ');
                      return (
                        <div
                          key={ann.id}
                          className="rounded-xl border border-white/[0.08] bg-[#061735]/80 p-3.5 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-semibold text-white">{ann.title}</div>
                              <div className="mt-0.5 text-[11px] text-[#FFD700]">
                                {ann.category} · Cible : {targetLabels} · {ann.authorName} ·{' '}
                                {formatDateFr(ann.publishedAt)}
                              </div>
                            </div>
                            {(user.role === 'admin_principal' || ann.authorId === user.id) && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteAnnouncement(ann.id)}
                                aria-label="Supprimer l’annonce"
                                className="rounded-lg p-1.5 text-red-300 hover:bg-red-500/15"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                          <p className="mt-2 whitespace-pre-wrap text-[#C3D1E6]">{ann.content}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* SUBTAB 5: SUIVI PÉDAGOGIQUE COLLECTIF */}
          {subTab === 'analytics' && (
            <div className="space-y-5">
              <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-xl border border-white/[0.08] bg-[#0B2348] p-3.5 tabular-nums">
                  <div className="text-[11px] text-[#9FB3D1]">Inscrits</div>
                  <div className="mt-1 text-xl font-bold text-white">
                    {detail.analytics.enrolledStudentsCount}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0B2348] p-3.5 tabular-nums">
                  <div className="text-[11px] text-[#9FB3D1]">Étudiants actifs</div>
                  <div className="mt-1 text-xl font-bold text-white">
                    {detail.analytics.activeStudentsCount}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0B2348] p-3.5 tabular-nums">
                  <div className="text-[11px] text-[#9FB3D1]">Moyenne générale</div>
                  <div className="mt-1 text-xl font-bold text-[#FFD700]">
                    {detail.analytics.generalAveragePct !== null
                      ? `${detail.analytics.generalAveragePct}%`
                      : '—'}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0B2348] p-3.5 tabular-nums">
                  <div className="text-[11px] text-[#9FB3D1]">Réussite examens</div>
                  <div className="mt-1 text-xl font-bold text-emerald-300">
                    {detail.analytics.examPassRatePct !== null
                      ? `${detail.analytics.examPassRatePct}%`
                      : '—'}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0B2348] p-3.5 tabular-nums">
                  <div className="text-[11px] text-[#9FB3D1]">Exercices faits</div>
                  <div className="mt-1 text-xl font-bold text-white">
                    {detail.analytics.exercisesCount}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0B2348] p-3.5 tabular-nums">
                  <div className="text-[11px] text-[#9FB3D1]">Progression moy.</div>
                  <div className="mt-1 text-xl font-bold text-white">
                    {detail.analytics.averageProgressionPct}%
                  </div>
                </div>
              </section>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5">
                  <h3 className="mb-2 text-sm font-semibold text-emerald-300">
                    Domaines les mieux maîtrisés
                  </h3>
                  {detail.analytics.bestMasteredDomains.length === 0 ? (
                    <p className="text-xs text-[#9FB3D1]">
                      Pas encore assez d’évaluations enregistrées.
                    </p>
                  ) : (
                    <ul className="space-y-2 text-xs tabular-nums">
                      {detail.analytics.bestMasteredDomains.map((d) => (
                        <li
                          key={d.domainId}
                          className="flex items-center justify-between rounded-lg bg-[#061735]/70 px-3 py-2"
                        >
                          <span className="text-white">{d.domainName}</span>
                          <span className="font-semibold text-emerald-300">
                            {d.averageScorePct}% ({d.evaluationsCount} éval.)
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5">
                  <h3 className="mb-2 text-sm font-semibold text-amber-300">
                    Domaines à renforcer
                  </h3>
                  {detail.analytics.domainsToReinforce.length === 0 ? (
                    <p className="text-xs text-[#9FB3D1]">
                      Aucun domaine en difficulté détecté pour l’instant.
                    </p>
                  ) : (
                    <ul className="space-y-2 text-xs tabular-nums">
                      {detail.analytics.domainsToReinforce.map((d) => (
                        <li
                          key={d.domainId}
                          className="flex items-center justify-between rounded-lg bg-[#061735]/70 px-3 py-2"
                        >
                          <span className="text-white">{d.domainName}</span>
                          <span className="font-semibold text-amber-300">
                            {d.averageScorePct}% ({d.evaluationsCount} éval.)
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              {detail.groupAnalytics.length > 0 && (
                <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5">
                  <h3 className="mb-3 text-sm font-semibold text-white">
                    Comparatif par groupe
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs tabular-nums">
                      <thead>
                        <tr className="border-b border-white/[0.1] text-[#9FB3D1]">
                          <th className="py-2 pr-3 font-medium">Groupe</th>
                          <th className="py-2 pr-3 font-medium">Inscrits</th>
                          <th className="py-2 pr-3 font-medium">Actifs</th>
                          <th className="py-2 pr-3 font-medium">Moy. générale</th>
                          <th className="py-2 pr-3 font-medium">Réussite examens</th>
                          <th className="py-2 font-medium">Progression moy.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {detail.groupAnalytics.map((ga) => (
                          <tr key={ga.scopeId}>
                            <td className="py-2.5 pr-3 font-semibold text-white">{ga.scopeName}</td>
                            <td className="py-2.5 pr-3 text-white">{ga.enrolledStudentsCount}</td>
                            <td className="py-2.5 pr-3 text-white">{ga.activeStudentsCount}</td>
                            <td className="py-2.5 pr-3 text-[#FFD700]">
                              {ga.generalAveragePct !== null ? `${ga.generalAveragePct}%` : '—'}
                            </td>
                            <td className="py-2.5 pr-3 text-emerald-300">
                              {ga.examPassRatePct !== null ? `${ga.examPassRatePct}%` : '—'}
                            </td>
                            <td className="py-2.5 text-white">{ga.averageProgressionPct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
