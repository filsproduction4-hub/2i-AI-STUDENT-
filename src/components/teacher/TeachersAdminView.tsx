import { useEffect, useState } from 'react';
import {
  BookMarked,
  Check,
  Edit3,
  FolderPlus,
  GraduationCap,
  Power,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { TeacherApiError, teacherClient } from '../../services/teacherClient';
import type {
  AdminUserProfile,
  AuditLogRecord,
  ImportedDocumentRecord,
  TeacherDomain,
  TeacherFormulaRecord,
  TeacherKnowledgeItem,
  TeacherRole,
  TeacherUser,
} from '../../types';

interface TeachersAdminViewProps {
  domains: TeacherDomain[];
  onDomainsChanged: () => void;
  onNotice: (msg: string) => void;
}

const inputCls =
  'w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3.5 py-2.5 text-sm text-white placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none min-h-[44px]';

export function TeachersAdminView({
  domains,
  onDomainsChanged,
  onNotice,
}: TeachersAdminViewProps) {
  const [teachers, setTeachers] = useState<TeacherUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add teacher form
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [selectedDomains, setSelectedDomains] = useState<string[]>(domains.map((d) => d.id));
  const [creating, setCreating] = useState(false);

  // All registered users search & role management
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<TeacherRole | 'all'>('all');
  const [roleBusyId, setRoleBusyId] = useState<string | null>(null);
  const [inspectedProfile, setInspectedProfile] = useState<AdminUserProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  // Inspect teacher contributions
  const [inspectedUser, setInspectedUser] = useState<TeacherUser | null>(null);
  const [contrib, setContrib] = useState<{
    knowledge: TeacherKnowledgeItem[];
    formulas: TeacherFormulaRecord[];
    documents: ImportedDocumentRecord[];
    history: AuditLogRecord[];
  } | null>(null);

  // Add domain / subdomain / chapter & edit domain
  const [newDomainName, setNewDomainName] = useState('');
  const [newDomainCode, setNewDomainCode] = useState('');
  const [newDomainDesc, setNewDomainDesc] = useState('');
  const [targetDomainId, setTargetDomainId] = useState(domains[0]?.id ?? '');
  const [newSubName, setNewSubName] = useState('');
  const [newChapterName, setNewChapterName] = useState('');

  const [editingDomainId, setEditingDomainId] = useState<string | null>(null);
  const [editDomainName, setEditDomainName] = useState('');
  const [editDomainCode, setEditDomainCode] = useState('');
  const [editDomainDesc, setEditDomainDesc] = useState('');
  const [forceDeleteDomainId, setForceDeleteDomainId] = useState<string | null>(null);
  const [domainBusyId, setDomainBusyId] = useState<string | null>(null);

  // Keep domain selections synced when domains list loads or updates
  useEffect(() => {
    const activeIds = domains.filter((d) => d.active !== false).map((d) => d.id);
    setSelectedDomains((prev) => {
      if (prev.length === 0 && activeIds.length > 0) return activeIds;
      const validPrev = prev.filter((id) => activeIds.includes(id));
      return validPrev.length > 0 ? validPrev : activeIds;
    });
    if (domains.length > 0 && !domains.some((d) => d.id === targetDomainId)) {
      setTargetDomainId(domains[0].id);
    }
  }, [domains, targetDomainId]);

  const load = async (search = userSearch, role = roleFilter) => {
    setLoading(true);
    try {
      const res = await teacherClient.getAdminUsers(search, role);
      setTeachers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load(userSearch, roleFilter);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [userSearch, roleFilter]);

  const toggleDomain = (id: string) => {
    setSelectedDomains((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleCreateTeacher = async () => {
    setError(null);
    if (!fullName.trim() || !email.trim() || password.length < 8) {
      setError('Nom, e-mail valide et mot de passe d’au moins 8 caractères requis.');
      return;
    }
    setCreating(true);
    try {
      const res = await teacherClient.createTeacher({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        domainIds: selectedDomains,
      });
      setTeachers((prev) => [...prev, { ...res.teacher, contributionsCount: 0, validatedCount: 0 }]);
      setFullName('');
      setEmail('');
      setPassword('');
      onNotice(`Compte enseignant créé pour ${res.teacher.fullName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création impossible.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (teacher: TeacherUser) => {
    setError(null);
    try {
      const res = await teacherClient.updateTeacher(teacher.id, { active: !teacher.active });
      setTeachers((prev) =>
        prev.map((t) => (t.id === teacher.id ? { ...t, active: res.teacher.active } : t)),
      );
      onNotice(
        res.teacher.active
          ? `Compte de ${res.teacher.fullName} réactivé.`
          : `Compte de ${res.teacher.fullName} désactivé.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action refusée.');
    }
  };

  const handleInspect = async (teacher: TeacherUser) => {
    setInspectedUser(teacher);
    setContrib(null);
    try {
      const data = await teacherClient.getTeacherContributions(teacher.id);
      setContrib(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les contributions.');
    }
  };

  const handleInspectProfile = async (user: TeacherUser) => {
    setLoadingProfile(true);
    setInspectedProfile(null);
    setError(null);
    try {
      const profile = await teacherClient.getAdminUserProfile(user.id);
      setInspectedProfile(profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger ce profil.');
    } finally {
      setLoadingProfile(false);
    }
  };

  const handleChangeRole = async (user: TeacherUser, nextRole: 'enseignant' | 'etudiant') => {
    setError(null);
    setRoleBusyId(user.id);
    try {
      const res = await teacherClient.changeUserRole(
        user.id,
        nextRole,
        nextRole === 'enseignant' ? domains.filter((d) => d.active !== false).map((d) => d.id) : undefined,
      );
      setTeachers((prev) =>
        prev.map((item) => (item.id === user.id ? { ...item, ...res.user } : item)),
      );
      if (inspectedProfile?.user.id === user.id) {
        setInspectedProfile((prev) => (prev ? { ...prev, user: res.user } : null));
      }
      onNotice(
        nextRole === 'enseignant'
          ? `${res.user.fullName} dispose maintenant du rôle enseignant.`
          : `Le rôle enseignant a été retiré à ${res.user.fullName} (retour en compte étudiant).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de modifier ce rôle.');
    } finally {
      setRoleBusyId(null);
    }
  };

  const handleAddDomain = async () => {
    if (!newDomainName.trim()) return;
    setError(null);
    try {
      const res = await teacherClient.addDomain({
        name: newDomainName.trim(),
        code: newDomainCode.trim(),
        description: newDomainDesc.trim(),
      });
      setNewDomainName('');
      setNewDomainCode('');
      setNewDomainDesc('');
      setTargetDomainId(res.domain.id);
      onDomainsChanged();
      onNotice(`Nouveau domaine « ${res.domain.name} » ajouté et synchronisé.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’ajouter le domaine.');
    }
  };

  const handleStartEditDomain = (d: TeacherDomain) => {
    setEditingDomainId(d.id);
    setEditDomainName(d.name);
    setEditDomainCode(d.code);
    setEditDomainDesc(d.description);
    setForceDeleteDomainId(null);
  };

  const handleSaveEditDomain = async (domainId: string) => {
    if (!editDomainName.trim()) return;
    setError(null);
    setDomainBusyId(domainId);
    try {
      const res = await teacherClient.updateDomain(domainId, {
        name: editDomainName.trim(),
        code: editDomainCode.trim(),
        description: editDomainDesc.trim(),
      });
      setEditingDomainId(null);
      onDomainsChanged();
      onNotice(`Domaine mis à jour : « ${res.domain.name} ».`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Modification impossible.');
    } finally {
      setDomainBusyId(null);
    }
  };

  const handleToggleDomainActive = async (d: TeacherDomain) => {
    setError(null);
    setDomainBusyId(d.id);
    const nextActive = d.active === false;
    try {
      await teacherClient.updateDomain(d.id, { active: nextActive });
      onDomainsChanged();
      onNotice(
        nextActive
          ? `Domaine « ${d.name} » réactivé dans toute l’application.`
          : `Domaine « ${d.name} » désactivé et masqué côté étudiant.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action refusée.');
    } finally {
      setDomainBusyId(null);
    }
  };

  const handleDeleteDomain = async (d: TeacherDomain, force = false) => {
    setError(null);
    setDomainBusyId(d.id);
    try {
      await teacherClient.deleteDomain(d.id, force);
      setForceDeleteDomainId(null);
      onDomainsChanged();
      onNotice(`Domaine « ${d.name} » supprimé.`);
    } catch (err) {
      if (err instanceof TeacherApiError && err.status === 409 && err.code === 'DOMAIN_IN_USE') {
        setForceDeleteDomainId(d.id);
      } else {
        setError(err instanceof Error ? err.message : 'Suppression impossible.');
      }
    } finally {
      setDomainBusyId(null);
    }
  };

  const handleAddSubdomain = async () => {
    if (!newSubName.trim() || !targetDomainId) return;
    setError(null);
    try {
      await teacherClient.addSubdomain(targetDomainId, {
        name: newSubName.trim(),
        description: '',
      });
      setNewSubName('');
      onDomainsChanged();
      onNotice('Nouveau sous-domaine ajouté.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’ajouter le sous-domaine.');
    }
  };

  const handleAddChapter = async () => {
    if (!newChapterName.trim() || !targetDomainId) return;
    setError(null);
    try {
      const res = await teacherClient.addChapter(targetDomainId, newChapterName.trim());
      setNewChapterName('');
      onDomainsChanged();
      onNotice(`Chapitre « ${res.chapter.name} » ajouté au domaine sélectionné.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’ajouter le chapitre.');
    }
  };

  const handleDeleteChapter = async (domainId: string, chapterId: string, chapterName: string) => {
    setError(null);
    try {
      await teacherClient.deleteChapter(domainId, chapterId);
      onDomainsChanged();
      onNotice(`Chapitre « ${chapterName} » retiré du référentiel.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression du chapitre impossible.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-white">Administration : enseignants et domaines</h2>
        <p className="mt-0.5 text-xs text-[#9FB3D1]">
          Section strictement réservée à l’administrateur principal (contrôle vérifié côté serveur).
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Add teacher */}
      <div className="space-y-4 rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 sm:p-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#FFD700]">
          <UserPlus className="h-4 w-4" />
          <span>Ajouter un enseignant</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="text"
            placeholder="Nom complet"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className={inputCls}
          />
          <input
            type="email"
            placeholder="Adresse e-mail"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputCls}
          />
          <input
            type="password"
            placeholder="Mot de passe initial (8+ car.)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputCls}
          />
        </div>
        <div>
          <span className="mb-2 block text-xs text-[#C3D1E6]">Domaines de compétence :</span>
          <div className="flex flex-wrap gap-2">
            {domains
              .filter((d) => d.active !== false)
              .map((d) => {
                const checked = selectedDomains.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => toggleDomain(d.id)}
                    className={`min-h-[38px] rounded-xl px-3.5 text-xs font-medium transition-colors ${
                      checked
                        ? 'bg-[#FFD700] text-[#061735]'
                        : 'border border-white/[0.14] bg-[#061735] text-[#C3D1E6]'
                    }`}
                  >
                    {d.name}
                  </button>
                );
              })}
          </div>
        </div>
        <button
          type="button"
          disabled={creating}
          onClick={() => void handleCreateTeacher()}
          className="min-h-[44px] rounded-xl bg-[#FFD700] px-5 text-sm font-semibold text-[#061735] hover:bg-[#FFE44D] disabled:opacity-50"
        >
          Créer le compte enseignant
        </button>
      </div>

      {/* List of ALL registered users with search, role filter & promotion/demotion */}
      <div className="space-y-4 rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#FFD700]">
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>Utilisateurs inscrits &amp; gestion des rôles ({teachers.length})</span>
          </div>
          <p className="text-[11px] text-[#9FB3D1]">
            Les visiteurs sans compte ne peuvent pas être nommés enseignants.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="relative sm:col-span-7">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#9FB3D1]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Rechercher par nom ou adresse e-mail…"
              aria-label="Rechercher un utilisateur inscrit"
              className={`${inputCls} pl-9`}
            />
          </div>
          <select
            aria-label="Filtrer par rôle"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as TeacherRole | 'all')}
            className={`${inputCls} sm:col-span-5`}
          >
            <option value="all" className="bg-[#061735]">Tous les rôles</option>
            <option value="etudiant" className="bg-[#061735]">Étudiants</option>
            <option value="enseignant" className="bg-[#061735]">Enseignants</option>
            <option value="admin_principal" className="bg-[#061735]">Administrateur principal</option>
          </select>
        </div>

        {loading ? (
          <div className="h-24 animate-pulse rounded-2xl bg-[#061735]/70" />
        ) : teachers.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#061735]/60 px-4 py-6 text-center text-xs text-[#9FB3D1]">
            Aucun utilisateur inscrit ne correspond à cette recherche.
          </div>
        ) : (
          <div className="space-y-3">
            {teachers.map((t) => {
              const isPrimaryAdmin = t.role === 'admin_principal';
              const isTeacher = t.role === 'enseignant';
              const isStudent = t.role === 'etudiant';
              const isBusyRole = roleBusyId === t.id;
              return (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.1] bg-[#061735]/80 p-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <span className="text-sm font-semibold text-white">{t.fullName}</span>
                      <span
                        className={`text-xs font-medium ${
                          isPrimaryAdmin
                            ? 'text-[#FFD700]'
                            : isTeacher
                              ? 'text-sky-300'
                              : 'text-[#C3D1E6]'
                        }`}
                      >
                        {isPrimaryAdmin
                          ? 'Administrateur principal'
                          : isTeacher
                            ? 'Enseignant'
                            : 'Étudiant'}
                      </span>
                      {t.authProvider === 'google' && (
                        <span className="text-[11px] text-[#9FB3D1]">· Google</span>
                      )}
                      <span
                        className={`text-xs ${t.active ? 'text-emerald-300' : 'text-red-300'}`}
                      >
                        · {t.active ? 'Actif' : 'Désactivé'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#9FB3D1]">{t.email}</p>
                    <p className="mt-1 text-[11px] text-[#9FB3D1]">
                      Contributions : {t.contributionsCount ?? 0} · Validées : {t.validatedCount ?? 0}
                      {isTeacher ? ` · Domaines : ${t.domainIds.join(', ') || 'aucun'}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleInspectProfile(t)}
                      className="min-h-[38px] rounded-xl border border-white/[0.14] bg-[#0B2348] px-3 text-xs text-white hover:border-[#FFD700]/40"
                    >
                      Profil
                    </button>
                    {(isTeacher || isPrimaryAdmin) && (
                      <button
                        type="button"
                        onClick={() => void handleInspect(t)}
                        className="min-h-[38px] rounded-xl border border-white/[0.14] bg-[#0B2348] px-3 text-xs text-white hover:border-[#FFD700]/40"
                      >
                        Contributions
                      </button>
                    )}
                    {isStudent && (
                      <button
                        type="button"
                        disabled={isBusyRole}
                        onClick={() => void handleChangeRole(t, 'enseignant')}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#FFD700]/45 bg-[#FFD700]/10 px-3 text-xs font-semibold text-[#FFD700] hover:bg-[#FFD700]/20 disabled:opacity-50"
                      >
                        <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Nommer enseignant</span>
                      </button>
                    )}
                    {isTeacher && (
                      <button
                        type="button"
                        disabled={isBusyRole}
                        onClick={() => void handleChangeRole(t, 'etudiant')}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
                      >
                        <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Retirer le rôle enseignant</span>
                      </button>
                    )}
                    {isPrimaryAdmin ? (
                      <span className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#FFD700]/30 bg-[#0B2348] px-3 text-xs text-[#FFD700]">
                        <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Protégé</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(t)}
                        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium ${
                          t.active
                            ? 'border-red-400/30 text-red-200 hover:bg-red-500/10'
                            : 'border-emerald-400/30 text-emerald-200 hover:bg-emerald-500/10'
                        }`}
                      >
                        {t.active ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                        <span>{t.active ? 'Désactiver' : 'Réactiver'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* User profile inspector */}
      {(loadingProfile || inspectedProfile) && (
        <div className="space-y-3 rounded-2xl border border-sky-400/30 bg-[#0B2348] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-white">
              Profil de {inspectedProfile?.user.fullName ?? '…'}
            </h4>
            <button
              type="button"
              onClick={() => setInspectedProfile(null)}
              className="text-xs text-[#9FB3D1] hover:text-white"
            >
              Fermer
            </button>
          </div>
          {loadingProfile || !inspectedProfile ? (
            <p className="text-xs text-[#9FB3D1]">Chargement du profil…</p>
          ) : (
            <div className="space-y-3 text-xs text-[#C3D1E6]">
              <p>
                {inspectedProfile.user.email} · Rôle :{' '}
                <strong className="text-white">{inspectedProfile.user.role}</strong> · Connexion :{' '}
                {inspectedProfile.user.authProvider === 'google' ? 'Google' : 'E-mail / mot de passe'} ·
                Inscrit le {new Date(inspectedProfile.user.createdAt).toLocaleDateString('fr-FR')}
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg border border-white/[0.08] bg-[#061735] p-2.5">
                  <div className="text-[11px] text-[#9FB3D1]">Exercices</div>
                  <div className="text-sm font-semibold text-white tabular-nums">
                    {inspectedProfile.stats.exercisesCount}
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.08] bg-[#061735] p-2.5">
                  <div className="text-[11px] text-[#9FB3D1]">Examens</div>
                  <div className="text-sm font-semibold text-white tabular-nums">
                    {inspectedProfile.stats.examAttemptsCount}
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.08] bg-[#061735] p-2.5">
                  <div className="text-[11px] text-[#9FB3D1]">Fiches / Docs</div>
                  <div className="text-sm font-semibold text-white tabular-nums">
                    {inspectedProfile.stats.contributionsCount} / {inspectedProfile.stats.documentsCount}
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.08] bg-[#061735] p-2.5">
                  <div className="text-[11px] text-[#9FB3D1]">Conversations</div>
                  <div className="text-sm font-semibold text-white tabular-nums">
                    {inspectedProfile.stats.savedConversationsCount}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Contributions inspector */}
      {inspectedUser && (
        <div className="space-y-3 rounded-2xl border border-[#FFD700]/30 bg-[#0B2348] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-[#FFD700]">
              Historique de {inspectedUser.fullName}
            </h4>
            <button
              type="button"
              onClick={() => setInspectedUser(null)}
              className="text-xs text-[#9FB3D1] hover:text-white"
            >
              Fermer
            </button>
          </div>
          {!contrib ? (
            <p className="text-xs text-[#9FB3D1]">Chargement...</p>
          ) : (
            <div className="space-y-2 text-xs text-[#C3D1E6]">
              <p>
                {contrib.knowledge.length} fiche(s) · {contrib.formulas.length} formule(s) ·{' '}
                {contrib.documents.length} document(s)
              </p>
              {contrib.knowledge.map((k) => (
                <div
                  key={k.id}
                  className="rounded-lg border border-white/[0.08] bg-[#061735] px-3 py-2"
                >
                  <span className="font-mono text-[#FFD700]">{k.code}</span> — {k.title} ({k.workflowStage})
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Domains & Chapters management */}
      <div className="space-y-5 rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 sm:p-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#FFD700]">
          <FolderPlus className="h-4 w-4" />
          <span>Gestion des domaines, chapitres et sous-domaines (source unique)</span>
        </div>

        {/* Add new domain */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <input
            type="text"
            placeholder="Nouveau domaine (ex. Fiscalité)"
            value={newDomainName}
            onChange={(e) => setNewDomainName(e.target.value)}
            className={`${inputCls} sm:col-span-4`}
          />
          <input
            type="text"
            placeholder="Code (ex. FIS)"
            value={newDomainCode}
            onChange={(e) => setNewDomainCode(e.target.value)}
            className={`${inputCls} sm:col-span-2`}
          />
          <input
            type="text"
            placeholder="Description courte (optionnel)"
            value={newDomainDesc}
            onChange={(e) => setNewDomainDesc(e.target.value)}
            className={`${inputCls} sm:col-span-4`}
          />
          <button
            type="button"
            onClick={() => void handleAddDomain()}
            className="min-h-[44px] rounded-xl bg-[#FFD700] px-4 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D] sm:col-span-2"
          >
            Ajouter domaine
          </button>
        </div>

        {/* Add subdomain or chapter scoped to selected domain */}
        <div className="grid grid-cols-1 gap-3 border-t border-white/[0.08] pt-4 sm:grid-cols-12">
          <select
            aria-label="Domaine cible pour sous-domaine ou chapitre"
            value={targetDomainId}
            onChange={(e) => setTargetDomainId(e.target.value)}
            className={`${inputCls} sm:col-span-4`}
          >
            {domains.map((d) => (
              <option key={d.id} value={d.id} className="bg-[#061735]">
                {d.name} {d.active === false ? '(Désactivé)' : ''}
              </option>
            ))}
          </select>

          <div className="flex gap-2 sm:col-span-4">
            <input
              type="text"
              placeholder="Nouveau chapitre"
              value={newChapterName}
              onChange={(e) => setNewChapterName(e.target.value)}
              className={inputCls}
            />
            <button
              type="button"
              onClick={() => void handleAddChapter()}
              className="min-h-[44px] shrink-0 rounded-xl border border-[#FFD700]/60 px-3 text-xs font-semibold text-[#FFD700] hover:bg-[#FFD700]/10"
            >
              + Chapitre
            </button>
          </div>

          <div className="flex gap-2 sm:col-span-4">
            <input
              type="text"
              placeholder="Nouveau sous-domaine"
              value={newSubName}
              onChange={(e) => setNewSubName(e.target.value)}
              className={inputCls}
            />
            <button
              type="button"
              onClick={() => void handleAddSubdomain()}
              className="min-h-[44px] shrink-0 rounded-xl border border-white/[0.2] px-3 text-xs font-semibold text-white hover:border-[#FFD700]/60"
            >
              + Sous-domaine
            </button>
          </div>
        </div>

        {/* Existing Domains List with Edit / Enable-Disable / Delete / Chapters */}
        <div className="space-y-3 border-t border-white/[0.08] pt-4">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-[#9FB3D1]">
            Domaines enregistrés ({domains.length})
          </h4>
          {domains.map((d) => {
            const isEditing = editingDomainId === d.id;
            const isInactive = d.active === false;
            const isBusy = domainBusyId === d.id;
            const chapters = d.chapters ?? [];
            return (
              <div
                key={d.id}
                className="space-y-3 rounded-xl border border-white/[0.1] bg-[#061735]/80 p-4"
              >
                {isEditing ? (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                    <input
                      type="text"
                      value={editDomainName}
                      onChange={(e) => setEditDomainName(e.target.value)}
                      placeholder="Nom du domaine"
                      className={`${inputCls} sm:col-span-4`}
                    />
                    <input
                      type="text"
                      value={editDomainCode}
                      onChange={(e) => setEditDomainCode(e.target.value)}
                      placeholder="Code"
                      className={`${inputCls} sm:col-span-2`}
                    />
                    <input
                      type="text"
                      value={editDomainDesc}
                      onChange={(e) => setEditDomainDesc(e.target.value)}
                      placeholder="Description"
                      className={`${inputCls} sm:col-span-4`}
                    />
                    <div className="flex gap-2 sm:col-span-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSaveEditDomain(d.id)}
                        aria-label={`Enregistrer ${d.name}`}
                        className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-[#FFD700] text-[#061735] hover:bg-[#FFE44D]"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingDomainId(null)}
                        aria-label="Annuler"
                        className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-white/[0.14] text-[#9FB3D1] hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#FFD700]">{d.code}</span>
                        <span className="text-sm font-semibold text-white">{d.name}</span>
                        <span className={isInactive ? 'text-red-300' : 'text-emerald-300'}>
                          · {isInactive ? 'Désactivé' : 'Actif'}
                        </span>
                      </div>
                      {d.description && (
                        <p className="mt-1 text-xs text-[#9FB3D1]">{d.description}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStartEditDomain(d)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.14] px-2.5 text-xs text-white hover:border-[#FFD700]/50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Modifier</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleDomainActive(d)}
                        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-xs ${
                          isInactive
                            ? 'border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/10'
                            : 'border-amber-400/40 text-amber-200 hover:bg-amber-500/10'
                        }`}
                      >
                        <Power className="h-3.5 w-3.5" />
                        <span>{isInactive ? 'Réactiver' : 'Désactiver'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteDomain(d, false)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-400/30 px-2.5 text-xs text-red-200 hover:bg-red-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Supprimer</span>
                      </button>
                    </div>
                  </div>
                )}

                {forceDeleteDomainId === d.id && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                    <span>
                      Ce domaine contient des fiches, formules ou documents liés. Confirmer la suppression définitive avec toutes ses données ?
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleDeleteDomain(d, true)}
                        className="rounded-lg bg-red-500 px-3 py-1 font-semibold text-white hover:bg-red-400"
                      >
                        Confirmer suppression
                      </button>
                      <button
                        type="button"
                        onClick={() => setForceDeleteDomainId(null)}
                        className="rounded-lg border border-white/20 px-3 py-1 text-white"
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                )}

                {/* Chapters & Subdomains list for this domain */}
                <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-2 text-[11px] text-[#9FB3D1]">
                  <span className="inline-flex items-center gap-1 font-medium text-[#C3D1E6]">
                    <BookMarked className="h-3.5 w-3.5 text-[#FFD700]" />
                    Chapitres ({chapters.length}) :
                  </span>
                  {chapters.length === 0 ? (
                    <span className="text-[#9FB3D1]/70">aucun chapitre dédié</span>
                  ) : (
                    chapters.map((ch) => (
                      <span
                        key={ch.id}
                        className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#0B2348] px-2 py-0.5 text-white"
                      >
                        <span>{ch.name}</span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteChapter(d.id, ch.id, ch.name)}
                          aria-label={`Supprimer chapitre ${ch.name}`}
                          className="text-[#9FB3D1] hover:text-red-300"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))
                  )}
                </div>

                {d.subdomains.length > 0 && (
                  <div className="text-[11px] text-[#9FB3D1]">
                    Sous-domaines : {d.subdomains.map((s) => s.name).join(' · ')}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
