import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { teacherClient } from '../../services/teacherClient';
import type { AuditLogRecord } from '../../types';

const ACTION_LABELS: Record<string, string> = {
  admin_bootstrap: 'Création admin initial',
  login: 'Connexion',
  teacher_created: 'Enseignant ajouté',
  teacher_updated: 'Enseignant modifié',
  teacher_deactivated: 'Enseignant désactivé',
  knowledge_created_draft: 'Brouillon créé',
  knowledge_created_submitted: 'Fiche créée et soumise',
  knowledge_updated: 'Fiche modifiée',
  knowledge_new_version: 'Nouvelle version créée',
  knowledge_submitted: 'Fiche soumise',
  knowledge_start_review: 'Vérification lancée',
  knowledge_validate: 'Fiche validée',
  knowledge_reject: 'Fiche rejetée',
  knowledge_archive: 'Fiche archivée',
  formula_created: 'Formule ajoutée',
  formula_deleted: 'Formule supprimée',
  document_imported: 'Document importé',
  domain_created: 'Domaine créé',
  subdomain_created: 'Sous-domaine créé',
  learning_request_updated: 'Demande mise à jour',
};

export function AuditHistoryView() {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await teacherClient.getAuditLogs(200);
      setLogs(res.logs);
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
    const q = query.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.actorName.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        (l.targetLabel ?? '').toLowerCase().includes(q) ||
        (l.rejectionReason ?? '').toLowerCase().includes(q),
    );
  }, [logs, query]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Historique et traçabilité</h2>
          <p className="mt-0.5 text-xs text-[#9FB3D1]">
            Journal complet des créations, modifications, validations et rejets avec motifs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.12] bg-[#0B2348] px-3.5 text-xs text-[#C3D1E6] hover:text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Actualiser
        </button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9FB3D1]" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filtrer par auteur, action, fiche ou motif..."
          className="min-h-[44px] w-full rounded-xl border border-white/[0.14] bg-[#0B2348] pr-4 pl-10 text-sm text-white placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none"
        />
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-32 animate-pulse rounded-2xl bg-[#0B2348]/70" />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-8 text-center text-sm text-[#9FB3D1]">
          Aucune entrée dans l’historique.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((log) => (
            <div
              key={log.id}
              className="rounded-xl border border-white/[0.09] bg-[#0B2348] p-3.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#FFD700]">
                  {ACTION_LABELS[log.action] || log.action}
                </span>
                <span className="tabular-nums text-[#9FB3D1]">
                  {new Date(log.createdAt).toLocaleString('fr-FR')}
                </span>
              </div>
              <p className="mt-1 text-white">
                <span className="text-[#9FB3D1]">Par :</span> {log.actorName}{' '}
                {log.targetLabel ? `· ${log.targetLabel}` : ''}
              </p>
              {log.details && <p className="mt-1 text-[#C3D1E6]">{log.details}</p>}
              {log.rejectionReason && (
                <p className="mt-1 text-red-200">Motif du rejet : {log.rejectionReason}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
