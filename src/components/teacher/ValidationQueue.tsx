import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
  Edit3,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { teacherClient } from '../../services/teacherClient';
import type {
  PublicationLifecycleStatus,
  TeacherKnowledgeItem,
  TeacherUser,
} from '../../types';

interface ValidationQueueProps {
  user: TeacherUser;
  onEditItem: (item: TeacherKnowledgeItem) => void;
  onNotice: (msg: string) => void;
}

function getLifecycle(item: TeacherKnowledgeItem): PublicationLifecycleStatus {
  if (item.lifecycleStatus) return item.lifecycleStatus;
  switch (item.workflowStage) {
    case 'published':
    case 'valide':
      return 'published';
    case 'approved':
      return 'approved';
    case 'under_review':
    case 'en_cours':
      return 'under_review';
    case 'pending':
    case 'soumis':
      return 'pending';
    case 'rejected':
    case 'rejete':
      return 'rejected';
    case 'archived':
    case 'archive':
      return 'archived';
    default:
      return item.status === 'valide' ? 'published' : 'draft';
  }
}

const STAGE_LABELS: Record<PublicationLifecycleStatus, { label: string; color: string }> = {
  draft: { label: 'Brouillon', color: 'text-[#9FB3D1]' },
  pending: { label: 'En attente de validation', color: 'text-[#FFD700]' },
  under_review: { label: 'En vérification', color: 'text-sky-300' },
  approved: { label: 'Approuvée', color: 'text-indigo-300' },
  published: { label: 'Validée et publiée', color: 'text-emerald-300' },
  rejected: { label: 'Refusée', color: 'text-red-300' },
  archived: { label: 'Archivée', color: 'text-[#9FB3D1]/70' },
};

const FILTERS: Array<{ id: 'tous' | PublicationLifecycleStatus; label: string }> = [
  { id: 'tous', label: 'Tous' },
  { id: 'pending', label: 'Soumis' },
  { id: 'under_review', label: 'En cours' },
  { id: 'approved', label: 'Approuvés' },
  { id: 'published', label: 'Publiés' },
  { id: 'draft', label: 'Brouillons' },
  { id: 'rejected', label: 'Rejetés' },
  { id: 'archived', label: 'Archivés' },
];

export function ValidationQueue({ user, onEditItem, onNotice }: ValidationQueueProps) {
  const [items, setItems] = useState<TeacherKnowledgeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'tous' | PublicationLifecycleStatus>('tous');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const isAdmin = user.role === 'admin_principal';

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await teacherClient.getKnowledgeItems();
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    if (filter === 'tous') return items;
    return items.filter((i) => getLifecycle(i) === filter);
  }, [items, filter]);

  const handleSubmit = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      const res = await teacherClient.submitKnowledge(id);
      setItems((prev) => prev.map((x) => (x.id === id ? res.item : x)));
      onNotice(`« ${res.item.title} » soumise pour validation.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la soumission.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReview = async (
    id: string,
    action: 'start_review' | 'approve' | 'publish' | 'reject' | 'archive',
    reason?: string,
  ) => {
    setBusyId(id);
    setError(null);
    try {
      const res = await teacherClient.reviewKnowledge(id, action, reason);
      setItems((prev) => prev.map((x) => (x.id === id ? res.item : x)));
      setRejectingId(null);
      setRejectReason('');
      const labels: Record<typeof action, string> = {
        start_review: 'prise en vérification',
        approve: 'approuvée (en attente de publication)',
        publish: 'publiée et indexée dans le moteur de recherche',
        reject: 'rejetée avec motif',
        archive: 'archivée et retirée du chat',
      };
      onNotice(`Fiche « ${res.item.title} » ${labels[action]}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action refusée.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-white">
          {isAdmin ? 'Validation et publication des connaissances' : 'Mes contributions et cours publiés'}
        </h2>
        <p className="mt-0.5 text-xs text-[#9FB3D1]">
          {isAdmin
            ? 'Seules les connaissances au statut « published » et indexées avec succès sont accessibles à l’assistant.'
            : 'Seul l’administrateur/modérateur peut publier une fiche. Modifier une fiche publiée crée une nouvelle version.'}
        </p>
      </div>

      {/* Filters */}
      <div className="scrollbar-navy flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`min-h-[40px] shrink-0 rounded-xl px-3.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#FFD700] text-[#061735]'
                  : 'border border-white/[0.12] bg-[#0B2348] text-[#C3D1E6] hover:text-white'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-[#0B2348]/70" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-8 text-center text-sm text-[#9FB3D1]">
          Aucune fiche dans cette catégorie.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const lifecycle = getLifecycle(item);
            const stage = STAGE_LABELS[lifecycle];
            const isOwner = item.authorId === user.id;
            const canEdit = isAdmin || isOwner;
            const canSubmit =
              (isAdmin || isOwner) && (lifecycle === 'draft' || lifecycle === 'rejected');

            return (
              <article
                key={item.id}
                className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span className="font-mono text-[#FFD700]">{item.code}</span>
                      <span className="text-[#9FB3D1]">{item.domainName || item.domainId}</span>
                      <span className="text-[#9FB3D1]">v{item.version}</span>
                      <span className={`font-semibold ${stage.color}`}>{stage.label}</span>
                      {lifecycle === 'published' && (
                        <span
                          className={
                            item.indexingStatus === 'indexed'
                              ? 'text-emerald-300'
                              : item.indexingStatus === 'error'
                                ? 'text-red-300'
                                : 'text-amber-300'
                          }
                        >
                          {item.indexingStatus === 'indexed'
                            ? '· Indexée'
                            : item.indexingStatus === 'error'
                              ? '· Erreur d’indexation'
                              : '· Non indexée'}
                        </span>
                      )}
                      {item.isTestData && (
                        <span className="text-[#9FB3D1]/70">Donnée de test</span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-base font-semibold text-white">{item.title}</h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#C3D1E6]">
                      {item.definition}
                    </p>
                    <p className="mt-2 text-[11px] text-[#9FB3D1]">
                      Auteur : {item.author}
                      {item.sourceDocumentName && (
                        <>
                          {' '}· Source : <span className="text-[#FFD700]">{item.sourceDocumentName}</span>
                          {item.sourcePage ? <span className="font-mono text-[#FFD700]"> (p. {item.sourcePage})</span> : null}
                        </>
                      )}
                      {item.moderatorName && (
                        <> · Modérateur : {item.moderatorName}</>
                      )}
                      {item.publishedAt && (
                        <> · Publiée le {new Date(item.publishedAt).toLocaleDateString('fr-FR')}</>
                      )}
                    </p>
                  </div>
                </div>

                {lifecycle === 'rejected' && item.rejectionReason && (
                  <div className="mt-3 rounded-xl border border-red-400/25 bg-red-500/10 px-3.5 py-2 text-xs text-red-200">
                    <strong>Motif du rejet :</strong> {item.rejectionReason}
                  </div>
                )}

                {item.indexingStatus === 'error' && item.indexingError && (
                  <div className="mt-3 rounded-xl border border-red-400/25 bg-red-500/10 px-3.5 py-2 text-xs text-red-200">
                    <strong>Erreur d’indexation :</strong> {item.indexingError}
                  </div>
                )}

                {/* Actions */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onEditItem(item)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.14] bg-[#061735] px-3 text-xs font-medium text-white hover:border-[#FFD700]/50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>{lifecycle === 'published' ? 'Nouvelle version' : 'Modifier'}</span>
                    </button>
                  )}

                  {canSubmit && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleSubmit(item.id)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FFD700] px-3 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D] disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Soumettre</span>
                    </button>
                  )}

                  {isAdmin && (lifecycle === 'pending' || lifecycle === 'draft') && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleReview(item.id, 'start_review')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-sky-400/30 bg-sky-500/10 px-3 text-xs font-medium text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>Vérifier</span>
                    </button>
                  )}

                  {isAdmin &&
                    (lifecycle === 'pending' ||
                      lifecycle === 'under_review' ||
                      lifecycle === 'draft') && (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleReview(item.id, 'approve')}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-indigo-400/30 bg-indigo-500/10 px-3 text-xs font-medium text-indigo-200 hover:bg-indigo-500/20 disabled:opacity-50"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Approuver</span>
                      </button>
                    )}

                  {isAdmin && lifecycle !== 'published' && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleReview(item.id, 'publish')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-semibold text-[#061735] hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Valider et publier</span>
                    </button>
                  )}

                  {isAdmin && lifecycle !== 'rejected' && lifecycle !== 'archived' && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => {
                        setRejectingId(rejectingId === item.id ? null : item.id);
                        setRejectReason('');
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-400/30 bg-red-500/10 px-3 text-xs font-medium text-red-200 hover:bg-red-500/20 disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Rejeter</span>
                    </button>
                  )}

                  {isAdmin && lifecycle === 'published' && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleReview(item.id, 'archive')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.14] px-3 text-xs text-[#9FB3D1] hover:text-white disabled:opacity-50"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>Archiver</span>
                    </button>
                  )}
                </div>

                {/* Inline rejection reason input */}
                {isAdmin && rejectingId === item.id && (
                  <div className="mt-3 space-y-2 rounded-xl border border-red-400/25 bg-[#061735] p-3">
                    <label className="block text-xs font-medium text-red-200">
                      Motif du rejet pédagogique
                    </label>
                    <textarea
                      rows={2}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Ex. : Préciser la formule ou ajouter une source officielle."
                      className="w-full rounded-lg border border-white/[0.14] bg-[#0B2348] p-2.5 text-xs text-white focus:border-red-300 focus:outline-none"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={!rejectReason.trim() || busyId === item.id}
                        onClick={() => void handleReview(item.id, 'reject', rejectReason.trim())}
                        className="min-h-[40px] rounded-lg bg-red-500 px-3.5 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-50"
                      >
                        Confirmer le rejet
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectingId(null)}
                        className="min-h-[40px] px-3 text-xs text-[#9FB3D1] hover:text-white"
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
