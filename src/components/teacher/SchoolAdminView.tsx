import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Archive,
  BarChart3,
  CalendarRange,
  GraduationCap,
  Layers,
  PauseCircle,
  PlayCircle,
  Plus,
  RotateCcw,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { classClient } from '../../services/classClient';
import { teacherClient } from '../../services/teacherClient';
import type {
  AcademicYearRecord,
  AdminAssignmentSummary,
  AdminClassSummary,
  AdminStudentSummary,
  PedagogicalOverviewResponse,
  TeacherDomain,
  TeacherUser,
} from '../../types';

interface SchoolAdminViewProps {
  domains: TeacherDomain[];
  onNotice: (msg: string) => void;
}

type AdminSubTab = 'classes' | 'groups' | 'enrollments' | 'assignments' | 'years' | 'stats';

const ADMIN_TABS: Array<{ id: AdminSubTab; label: string; icon: typeof GraduationCap }> = [
  { id: 'classes', label: 'Gestion des classes', icon: GraduationCap },
  { id: 'groups', label: 'Gestion des groupes', icon: Layers },
  { id: 'enrollments', label: 'Gestion des inscriptions', icon: UserPlus },
  { id: 'assignments', label: 'Gestion des affectations', icon: UserCheck },
  { id: 'years', label: 'Années académiques', icon: CalendarRange },
  { id: 'stats', label: 'Statistiques générales', icon: BarChart3 },
];

const inputCls =
  'min-h-[42px] w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3 text-xs text-white placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none';

export function SchoolAdminView({ domains, onNotice }: SchoolAdminViewProps) {
  const [subTab, setSubTab] = useState<AdminSubTab>('classes');
  const [years, setYears] = useState<AcademicYearRecord[]>([]);
  const [classes, setClasses] = useState<AdminClassSummary[]>([]);
  const [students, setStudents] = useState<AdminStudentSummary[]>([]);
  const [teachers, setTeachers] = useState<TeacherUser[]>([]);
  const [assignments, setAssignments] = useState<AdminAssignmentSummary[]>([]);
  const [overview, setOverview] = useState<PedagogicalOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Class form
  const [clsName, setClsName] = useState('');
  const [clsLevel, setClsLevel] = useState('Master 1');
  const [clsYearId, setClsYearId] = useState('');
  const [clsDesc, setClsDesc] = useState('');
  const [clsDomains, setClsDomains] = useState<string[]>(() =>
    domains.filter((d) => d.active !== false).map((d) => d.id),
  );
  const [clsAllowRequests, setClsAllowRequests] = useState(true);

  // Group form
  const [grpClassId, setGrpClassId] = useState('');
  const [grpName, setGrpName] = useState('');
  const [grpDesc, setGrpDesc] = useState('');

  // Enrollment form
  const [enrClassId, setEnrClassId] = useState('');
  const [enrMode, setEnrMode] = useState<'existing' | 'email'>('existing');
  const [enrStudentId, setEnrStudentId] = useState('');
  const [enrEmail, setEnrEmail] = useState('');
  const [enrFullName, setEnrFullName] = useState('');
  const [enrGroupIds, setEnrGroupIds] = useState<string[]>([]);

  // Teacher assignment form
  const [asnTeacherId, setAsnTeacherId] = useState('');
  const [asnClassId, setAsnClassId] = useState('');
  const [asnAllGroups, setAsnAllGroups] = useState(true);
  const [asnGroupIds, setAsnGroupIds] = useState<string[]>([]);
  const [asnDomainIds, setAsnDomainIds] = useState<string[]>([]);

  // Academic Year form
  const [yrName, setYrName] = useState('2025-2026');
  const [yrStart, setYrStart] = useState('2025-09-01');
  const [yrEnd, setYrEnd] = useState('2026-07-31');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [yrsRes, clsRes, stuRes, usrRes, asnRes, ovRes] = await Promise.all([
        classClient.getAcademicYears(),
        classClient.getAdminClasses(),
        classClient.getAdminStudents(),
        teacherClient.getTeachers(),
        classClient.getAssignments(),
        classClient.getPedagogicalOverview(),
      ]);
      setYears(yrsRes.academicYears);
      setClasses(clsRes.classes);
      setStudents(stuRes.students);
      setTeachers(usrRes.teachers.filter((u) => u.active));
      setAssignments(asnRes.assignments);
      setOverview(ovRes);

      if (!clsYearId && yrsRes.academicYears.length > 0) {
        const activeYr = yrsRes.academicYears.find((y) => y.status === 'active');
        setClsYearId(activeYr?.id ?? yrsRes.academicYears[0].id);
      }
      if (!grpClassId && clsRes.classes.length > 0) setGrpClassId(clsRes.classes[0].id);
      if (!enrClassId && clsRes.classes.length > 0) setEnrClassId(clsRes.classes[0].id);
      if (!asnClassId && clsRes.classes.length > 0) setAsnClassId(clsRes.classes[0].id);
      if (!asnTeacherId && usrRes.teachers.length > 0) {
        const firstTeacher =
          usrRes.teachers.find((u) => u.role === 'enseignant' && u.active) ?? usrRes.teachers[0];
        setAsnTeacherId(firstTeacher.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les données scolaires.');
    } finally {
      setLoading(false);
    }
  }, [asnClassId, asnTeacherId, clsYearId, enrClassId, grpClassId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const activeDomains = domains.filter((d) => d.active !== false);

  const handleCreateClass = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await classClient.createClass({
        name: clsName.trim(),
        description: clsDesc.trim(),
        studyLevel: clsLevel.trim(),
        academicYearId: clsYearId || undefined,
        domainIds: clsDomains,
        allowJoinRequests: clsAllowRequests,
      });
      setClsName('');
      setClsDesc('');
      onNotice('Classe créée avec succès.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création de la classe.');
    }
  };

  const handleArchiveClass = async (classId: string, archive: boolean) => {
    try {
      await classClient.archiveClass(classId, archive);
      onNotice(archive ? 'Classe archivée.' : 'Classe réactivée.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
    }
  };

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (!grpClassId) return;
    setError(null);
    try {
      await classClient.createGroup(grpClassId, {
        name: grpName.trim(),
        description: grpDesc.trim(),
      });
      setGrpName('');
      setGrpDesc('');
      onNotice('Groupe créé avec succès.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de créer le groupe.');
    }
  };

  const handleToggleGroupArchive = async (groupId: string, nextStatus: 'active' | 'archived') => {
    try {
      await classClient.updateGroup(groupId, { status: nextStatus });
      onNotice(nextStatus === 'archived' ? 'Groupe archivé.' : 'Groupe réactivé.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de modifier ce groupe.');
    }
  };

  const handleEnrollStudent = async (e: FormEvent) => {
    e.preventDefault();
    if (!enrClassId) return;
    setError(null);
    try {
      const res = await classClient.enrollStudent(enrClassId, {
        studentId: enrMode === 'existing' ? enrStudentId : undefined,
        email: enrMode === 'email' ? enrEmail.trim() : undefined,
        fullName: enrMode === 'email' ? enrFullName.trim() : undefined,
        groupIds: enrGroupIds,
      });
      setEnrEmail('');
      setEnrFullName('');
      setEnrGroupIds([]);
      onNotice(
        res.alreadyEnrolled
          ? `${res.student.fullName} était déjà inscrit — groupes mis à jour sans doublon.`
          : `${res.student.fullName} inscrit dans la classe.`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inscription impossible.');
    }
  };

  const handleCreateAssignment = async (e: FormEvent) => {
    e.preventDefault();
    if (!asnTeacherId || !asnClassId) return;
    setError(null);
    try {
      await classClient.createAssignment({
        teacherId: asnTeacherId,
        classId: asnClassId,
        allGroups: asnAllGroups,
        groupIds: asnAllGroups ? [] : asnGroupIds,
        domainIds: asnDomainIds,
      });
      onNotice('Affectation enseignant enregistrée.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Affectation impossible.');
    }
  };

  const handleToggleAssignmentStatus = async (asn: AdminAssignmentSummary) => {
    try {
      const next = asn.status === 'active' ? 'suspended' : 'active';
      await classClient.updateAssignment(asn.id, {
        status: next,
        suspendedReason: next === 'suspended' ? 'Accès suspendu par l’administrateur.' : '',
      });
      onNotice(next === 'suspended' ? 'Accès enseignant suspendu.' : 'Affectation réactivée.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    }
  };

  const handleCreateYear = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await classClient.createAcademicYear({
        name: yrName.trim(),
        startDate: yrStart,
        endDate: yrEnd,
      });
      onNotice('Année académique créée.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création impossible.');
    }
  };

  const handleCloseYear = async (yearId: string) => {
    try {
      const res = await classClient.closeAcademicYear(yearId, true);
      onNotice(
        `Année clôturée (${res.archivedClassesCount} classe(s) archivée(s)). Tous les historiques et résultats restent conservés.`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clôture impossible.');
    }
  };

  const selectedEnrClass = classes.find((c) => c.id === enrClassId);
  const selectedAsnClass = classes.find((c) => c.id === asnClassId);
  const selectedGrpClass = classes.find((c) => c.id === grpClassId);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-white">Administration scolaire</h2>
          <p className="text-xs text-[#9FB3D1]">
            Gestion complète des classes, groupes, inscriptions sans doublon, affectations enseignants et années académiques
          </p>
        </div>

        <nav className="scrollbar-navy flex gap-1.5 overflow-x-auto pb-1">
          {ADMIN_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#FFD700] text-[#061735]'
                    : 'bg-[#061735]/70 text-[#C3D1E6] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="whitespace-nowrap">{tab.label}</span>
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

      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348]/60 p-6 text-center text-xs text-[#9FB3D1]">
          Chargement de l’administration scolaire...
        </div>
      ) : (
        <>
          {/* TAB 1: GESTION DES CLASSES */}
          {subTab === 'classes' && (
            <div className="space-y-5">
              <form
                onSubmit={(e) => void handleCreateClass(e)}
                className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4"
              >
                <h3 className="text-sm font-semibold text-white">Créer une nouvelle classe</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    value={clsName}
                    onChange={(e) => setClsName(e.target.value)}
                    placeholder="Nom (ex. : Licence Banque-Finance L3)"
                    className={inputCls}
                  />
                  <input
                    type="text"
                    required
                    value={clsLevel}
                    onChange={(e) => setClsLevel(e.target.value)}
                    placeholder="Niveau (ex. : Licence 3 / Master 1)"
                    className={inputCls}
                  />
                  <select
                    value={clsYearId}
                    onChange={(e) => setClsYearId(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">Année académique active (auto)</option>
                    {years.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name} ({y.status === 'closed' ? 'Clôturée' : 'Active'})
                      </option>
                    ))}
                  </select>
                </div>

                <input
                  type="text"
                  value={clsDesc}
                  onChange={(e) => setClsDesc(e.target.value)}
                  placeholder="Description pédagogique de la classe..."
                  className={inputCls}
                />

                <div>
                  <div className="mb-1.5 text-[11px] text-[#C3D1E6]">Domaines associés</div>
                  <div className="flex flex-wrap gap-3 rounded-xl border border-white/[0.1] bg-[#061735] p-3 text-xs">
                    {activeDomains.map((d) => (
                      <label key={d.id} className="inline-flex items-center gap-1.5 text-white">
                        <input
                          type="checkbox"
                          checked={clsDomains.includes(d.id)}
                          onChange={(e) =>
                            setClsDomains((prev) =>
                              e.target.checked
                                ? [...prev, d.id]
                                : prev.filter((id) => id !== d.id),
                            )
                          }
                        />
                        <span>{d.name}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-[#C3D1E6]">
                    <input
                      type="checkbox"
                      checked={clsAllowRequests}
                      onChange={(e) => setClsAllowRequests(e.target.checked)}
                    />
                    <span>Autoriser les demandes d’intégration par les étudiants</span>
                  </label>
                  <button
                    type="submit"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FFD700] px-4 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Créer la classe</span>
                  </button>
                </div>
              </form>

              <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">
                  Classes existantes ({classes.length})
                </h3>
                {classes.length === 0 ? (
                  <p className="text-xs text-[#9FB3D1]">Aucune classe enregistrée.</p>
                ) : (
                  <div className="space-y-2.5">
                    {classes.map((c) => (
                      <div
                        key={c.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#061735]/80 p-3.5 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-white">
                            {c.name}{' '}
                            <span
                              className={
                                c.status === 'active' ? 'text-emerald-300' : 'text-amber-300'
                              }
                            >
                              · {c.status === 'active' ? 'Active' : 'Archivée'}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[#9FB3D1] tabular-nums">
                            {c.studyLevel} · {c.academicYearName} · {c.studentsCount} étudiant(s) ·{' '}
                            {c.groups.length} groupe(s) · {c.domainNames.join(', ') || 'Aucun domaine'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleArchiveClass(c.id, c.status === 'active')}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/[0.14] px-3 py-1.5 text-xs text-white hover:border-[#FFD700]/50"
                        >
                          {c.status === 'active' ? (
                            <>
                              <Archive className="h-3.5 w-3.5" />
                              <span>Archiver</span>
                            </>
                          ) : (
                            <>
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Restaurer</span>
                            </>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: GESTION DES GROUPES */}
          {subTab === 'groups' && (
            <div className="space-y-5">
              <form
                onSubmit={(e) => void handleCreateGroup(e)}
                className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4"
              >
                <h3 className="text-sm font-semibold text-white">Créer un groupe dans une classe</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <select
                    value={grpClassId}
                    onChange={(e) => setGrpClassId(e.target.value)}
                    required
                    className={inputCls}
                  >
                    <option value="">Choisir une classe...</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.studyLevel})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={grpName}
                    onChange={(e) => setGrpName(e.target.value)}
                    placeholder="Nom du groupe (ex. : Groupe A)"
                    className={inputCls}
                  />
                  <input
                    type="text"
                    value={grpDesc}
                    onChange={(e) => setGrpDesc(e.target.value)}
                    placeholder="Description (optionnel)"
                    className={inputCls}
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={!grpClassId}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FFD700] px-4 text-xs font-bold text-[#061735] hover:bg-[#FFE44D] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Créer le groupe</span>
                  </button>
                </div>
              </form>

              {selectedGrpClass && (
                <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-white">
                    Groupes de « {selectedGrpClass.name} » ({selectedGrpClass.groups.length})
                  </h3>
                  {selectedGrpClass.groups.length === 0 ? (
                    <p className="text-xs text-[#9FB3D1]">Aucun groupe créé dans cette classe.</p>
                  ) : (
                    <div className="space-y-2">
                      {selectedGrpClass.groups.map((g) => (
                        <div
                          key={g.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#061735]/80 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <span className="font-semibold text-white">{g.name}</span>{' '}
                            <span className="text-[#9FB3D1]">
                              · {g.status === 'active' ? 'Actif' : 'Archivé'}
                              {g.description ? ` · ${g.description}` : ''}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleGroupArchive(
                                g.id,
                                g.status === 'active' ? 'archived' : 'active',
                              )
                            }
                            className="rounded-lg border border-white/[0.14] px-3 py-1 text-white hover:border-[#FFD700]/50"
                          >
                            {g.status === 'active' ? 'Archiver' : 'Réactiver'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {/* TAB 3: GESTION DES INSCRIPTIONS (ANTI-DOUBLON) */}
          {subTab === 'enrollments' && (
            <form
              onSubmit={(e) => void handleEnrollStudent(e)}
              className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4"
            >
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Inscrire ou rattacher un étudiant à une classe
                </h3>
                <p className="mt-0.5 text-xs text-[#9FB3D1]">
                  Recherche automatique par e-mail pour éviter tout doublon de compte étudiant.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <select
                  value={enrClassId}
                  onChange={(e) => {
                    setEnrClassId(e.target.value);
                    setEnrGroupIds([]);
                  }}
                  required
                  className={inputCls}
                >
                  <option value="">Classe cible...</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.studyLevel})
                    </option>
                  ))}
                </select>
                <select
                  value={enrMode}
                  onChange={(e) => setEnrMode(e.target.value as 'existing' | 'email')}
                  className={inputCls}
                >
                  <option value="existing">Sélectionner un étudiant existant</option>
                  <option value="email">Inscrire / rattacher par adresse e-mail</option>
                </select>
              </div>

              {enrMode === 'existing' ? (
                <select
                  value={enrStudentId}
                  onChange={(e) => setEnrStudentId(e.target.value)}
                  required
                  className={inputCls}
                >
                  <option value="">Choisir un compte étudiant ({students.length})...</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} — {s.email} ({s.classIds.length} classe(s))
                    </option>
                  ))}
                </select>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="email"
                    required
                    value={enrEmail}
                    onChange={(e) => setEnrEmail(e.target.value)}
                    placeholder="E-mail de l’étudiant"
                    className={inputCls}
                  />
                  <input
                    type="text"
                    value={enrFullName}
                    onChange={(e) => setEnrFullName(e.target.value)}
                    placeholder="Nom complet (requis si nouveau compte)"
                    className={inputCls}
                  />
                </div>
              )}

              {selectedEnrClass && selectedEnrClass.groups.length > 0 && (
                <div>
                  <div className="mb-1.5 text-[11px] text-[#C3D1E6]">
                    Associer directement à des groupes (optionnel)
                  </div>
                  <div className="flex flex-wrap gap-3 rounded-xl border border-white/[0.1] bg-[#061735] p-3 text-xs">
                    {selectedEnrClass.groups.map((g) => (
                      <label key={g.id} className="inline-flex items-center gap-1.5 text-white">
                        <input
                          type="checkbox"
                          checked={enrGroupIds.includes(g.id)}
                          onChange={(e) =>
                            setEnrGroupIds((prev) =>
                              e.target.checked
                                ? [...prev, g.id]
                                : prev.filter((id) => id !== g.id),
                            )
                          }
                        />
                        <span>{g.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FFD700] px-4 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Valider l’inscription</span>
                </button>
              </div>
            </form>
          )}

          {/* TAB 4: GESTION DES AFFECTATIONS ENSEIGNANTS */}
          {subTab === 'assignments' && (
            <div className="space-y-5">
              <form
                onSubmit={(e) => void handleCreateAssignment(e)}
                className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4"
              >
                <h3 className="text-sm font-semibold text-white">
                  Affecter un enseignant à une classe / des groupes
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <select
                    value={asnTeacherId}
                    onChange={(e) => setAsnTeacherId(e.target.value)}
                    required
                    className={inputCls}
                  >
                    <option value="">Choisir un enseignant...</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.fullName} ({t.email})
                      </option>
                    ))}
                  </select>
                  <select
                    value={asnClassId}
                    onChange={(e) => {
                      setAsnClassId(e.target.value);
                      setAsnGroupIds([]);
                    }}
                    required
                    className={inputCls}
                  >
                    <option value="">Choisir une classe...</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.studyLevel})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-white/[0.1] bg-[#061735] p-3 text-xs space-y-2">
                    <label className="inline-flex items-center gap-2 font-medium text-[#FFD700]">
                      <input
                        type="checkbox"
                        checked={asnAllGroups}
                        onChange={(e) => setAsnAllGroups(e.target.checked)}
                      />
                      <span>Accès à tous les groupes de la classe</span>
                    </label>
                    {!asnAllGroups && selectedAsnClass && (
                      <div className="flex flex-wrap gap-3 pt-1">
                        {selectedAsnClass.groups.map((g) => (
                          <label key={g.id} className="inline-flex items-center gap-1.5 text-white">
                            <input
                              type="checkbox"
                              checked={asnGroupIds.includes(g.id)}
                              onChange={(e) =>
                                setAsnGroupIds((prev) =>
                                  e.target.checked
                                    ? [...prev, g.id]
                                    : prev.filter((id) => id !== g.id),
                                )
                              }
                            />
                            <span>{g.name}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-white/[0.1] bg-[#061735] p-3 text-xs space-y-2">
                    <div className="font-medium text-[#C3D1E6]">Domaines couverts</div>
                    <div className="flex flex-wrap gap-3">
                      {activeDomains.map((d) => (
                        <label key={d.id} className="inline-flex items-center gap-1.5 text-white">
                          <input
                            type="checkbox"
                            checked={asnDomainIds.includes(d.id)}
                            onChange={(e) =>
                              setAsnDomainIds((prev) =>
                                e.target.checked
                                  ? [...prev, d.id]
                                  : prev.filter((id) => id !== d.id),
                              )
                            }
                          />
                          <span>{d.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FFD700] px-4 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    <span>Enregistrer l’affectation</span>
                  </button>
                </div>
              </form>

              <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">
                  Affectations en cours ({assignments.length})
                </h3>
                {assignments.length === 0 ? (
                  <p className="text-xs text-[#9FB3D1]">Aucune affectation enregistrée.</p>
                ) : (
                  <div className="space-y-2">
                    {assignments.map((a) => (
                      <div
                        key={a.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#061735]/80 p-3 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-white">
                            {a.teacherName} → {a.className}
                          </div>
                          <div className="text-[#9FB3D1]">
                            Groupes : {a.groupNames.join(', ')} · Statut :{' '}
                            <span
                              className={
                                a.status === 'active' ? 'text-emerald-300' : 'text-amber-300'
                              }
                            >
                              {a.status === 'active' ? 'Active' : 'Suspendue'}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleToggleAssignmentStatus(a)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.14] px-2.5 py-1 text-white hover:border-[#FFD700]/50"
                          >
                            {a.status === 'active' ? (
                              <>
                                <PauseCircle className="h-3.5 w-3.5 text-amber-300" />
                                <span>Suspendre</span>
                              </>
                            ) : (
                              <>
                                <PlayCircle className="h-3.5 w-3.5 text-emerald-300" />
                                <span>Réactiver</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void classClient.deleteAssignment(a.id).then(() => loadAll())
                            }
                            aria-label="Retirer l’affectation"
                            className="rounded-lg p-1.5 text-red-300 hover:bg-red-500/15"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 5: ANNÉES ACADÉMIQUES */}
          {subTab === 'years' && (
            <div className="space-y-5">
              <form
                onSubmit={(e) => void handleCreateYear(e)}
                className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4"
              >
                <h3 className="text-sm font-semibold text-white">Créer une année académique</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    value={yrName}
                    onChange={(e) => setYrName(e.target.value)}
                    placeholder="Ex. : 2025-2026"
                    className={inputCls}
                  />
                  <input
                    type="date"
                    required
                    value={yrStart}
                    onChange={(e) => setYrStart(e.target.value)}
                    className={inputCls}
                  />
                  <input
                    type="date"
                    required
                    value={yrEnd}
                    onChange={(e) => setYrEnd(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FFD700] px-4 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Créer l’année</span>
                  </button>
                </div>
              </form>

              <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">
                  Années académiques ({years.length})
                </h3>
                {years.map((y) => (
                  <div
                    key={y.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#061735]/80 p-3.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white">
                        {y.name}{' '}
                        <span
                          className={
                            y.status === 'active' ? 'text-emerald-300' : 'text-amber-300'
                          }
                        >
                          · {y.status === 'active' ? 'En cours' : 'Clôturée'}
                        </span>
                      </div>
                      <div className="text-[#9FB3D1] tabular-nums">
                        Du {y.startDate} au {y.endDate} · {y.classesCount ?? 0} classe(s) associée(s)
                      </div>
                    </div>
                    {y.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => void handleCloseYear(y.id)}
                        className="rounded-lg border border-amber-400/40 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/10"
                      >
                        Clôturer l’année (archiver les classes)
                      </button>
                    )}
                  </div>
                ))}
              </section>
            </div>
          )}

          {/* TAB 6: STATISTIQUES GÉNÉRALES */}
          {subTab === 'stats' && overview && (
            <div className="space-y-5">
              <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-white/[0.08] bg-[#0B2348] p-4 tabular-nums">
                  <div className="text-xs text-[#9FB3D1]">Classes actives / total</div>
                  <div className="mt-1 text-xl font-bold text-white">
                    {overview.totals.activeClassesCount} / {overview.totals.classesCount}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0B2348] p-4 tabular-nums">
                  <div className="text-xs text-[#9FB3D1]">Groupes</div>
                  <div className="mt-1 text-xl font-bold text-white">
                    {overview.totals.groupsCount}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0B2348] p-4 tabular-nums">
                  <div className="text-xs text-[#9FB3D1]">Étudiants · Enseignants</div>
                  <div className="mt-1 text-xl font-bold text-white">
                    {overview.totals.studentsCount} · {overview.totals.teachersCount}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0B2348] p-4 tabular-nums">
                  <div className="text-xs text-[#9FB3D1]">Moyenne examens globale</div>
                  <div className="mt-1 text-xl font-bold text-[#FFD700]">
                    {overview.totals.generalExamAveragePct !== null
                      ? `${overview.totals.generalExamAveragePct}%`
                      : '—'}
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5">
                <h3 className="mb-3 text-sm font-semibold text-white">
                  Synthèse pédagogique par classe active
                </h3>
                {overview.classSummaries.length === 0 ? (
                  <p className="text-xs text-[#9FB3D1]">Aucune classe active.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs tabular-nums">
                      <thead>
                        <tr className="border-b border-white/[0.1] text-[#9FB3D1]">
                          <th className="py-2 pr-3 font-medium">Classe</th>
                          <th className="py-2 pr-3 font-medium">Inscrits</th>
                          <th className="py-2 pr-3 font-medium">Actifs</th>
                          <th className="py-2 pr-3 font-medium">Moy. générale</th>
                          <th className="py-2 pr-3 font-medium">Examens terminés</th>
                          <th className="py-2 font-medium">Progression moy.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {overview.classSummaries.map((cs) => (
                          <tr key={cs.scopeId}>
                            <td className="py-2.5 pr-3 font-semibold text-white">{cs.scopeName}</td>
                            <td className="py-2.5 pr-3 text-white">{cs.enrolledStudentsCount}</td>
                            <td className="py-2.5 pr-3 text-white">{cs.activeStudentsCount}</td>
                            <td className="py-2.5 pr-3 text-[#FFD700]">
                              {cs.generalAveragePct !== null ? `${cs.generalAveragePct}%` : '—'}
                            </td>
                            <td className="py-2.5 pr-3 text-white">{cs.completedExamsCount}</td>
                            <td className="py-2.5 text-emerald-300">{cs.averageProgressionPct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
