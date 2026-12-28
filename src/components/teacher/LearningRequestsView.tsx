import { useEffect, useState } from 'react';
import { ArrowRight, Check, EyeOff } from 'lucide-react';
import { teacherClient } from '../../services/teacherClient';
import type {
  KnowledgeDraftPrefill,
  LearningRequestRecord,
  LearningRequestStatus,
} from '../../types';

interface LearningRequestsViewProps {
  onConvertToDraft: (prefill: KnowledgeDraftPrefill) => void;
  onNotice: (msg: string) => void;
}

const STATUS_LABELS: Record<LearningRequestStatus, { label: string; color: string }> = {
  ouverte: { label: 'À traiter', color: 'text-[#FFD700]' },
  en_cours: { label: 'En rédaction', color: 'text-sky-300' },
  traitee: { label: 'Traitée', color: 'text-emerald-300' },
  ignoree: { label: 'Ignorée', color: 'text-[#9FB3D1]/70' },
};

export function LearningRequestsView({
  onConvertToDraft,
  onNotice,
}: LearningRequestsViewProps) {
  const [requests, setRequests] = useState<LearningRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await teacherClient.getLearningRequests();
      setRequests(res.requests);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleStatus = async (id: string, status: LearningRequestStatus) => {
    try {
      const res = await teacherClient.updateLearningRequestStatus(id, status);
      setRequests((prev) => prev.map((r) => (r.id === id ? res.request : r)));
      onNotice('Statut de la demande mis à jour.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-white">Demandes d’apprentissage</h2>
        <p className="mt-0.5 text-xs text-[#9FB3D1]">
          Questions étudiantes appartenant à la Banque, Finance ou Assurance auxquelles l’IA n’a pas encore pu répondre (les questions hors domaine sont exclues automatiquement).
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-32 animate-pulse rounded-2xl bg-[#0B2348]/70" />
      ) : requests.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-8 text-center text-sm text-[#9FB3D1]">
          Aucune question sans réponse enregistrée pour le moment.
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((req) => {
            const st = STATUS_LABELS[req.status];
            return (
              <article
                key={req.id}
                className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className={`font-semibold ${st.color}`}>{st.label}</span>
                  <span className="text-[#9FB3D1]">
                    {req.domainName || 'Domaine BFA à préciser'}
                  </span>
                  <span className="tabular-nums text-[#C3D1E6]">
                    {req.similarCount} demande{req.similarCount > 1 ? 's' : ''}
                  </span>
                  <span className="text-[#9FB3D1]">
                    {new Date(req.updatedAt).toLocaleDateString('fr-FR')}
                  </span>
                </div>
                <p className="mt-2 text-sm font-medium text-white">{req.question}</p>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3">
                  {req.status !== 'traitee' && (
                    <button
                      type="button"
                      onClick={() =>
                        onConvertToDraft({
                          title: req.question.slice(0, 120),
                          domainId: req.domainId ?? undefined,
                          learningRequestId: req.id,
                        })
                      }
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FFD700] px-3.5 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D]"
                    >
                      <span>Transformer en connaissance</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {req.status !== 'traitee' && (
                    <button
                      type="button"
                      onClick={() => void handleStatus(req.id, 'traitee')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-400/30 px-3 text-xs text-emerald-200 hover:bg-emerald-500/10"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Marquer traitée</span>
                    </button>
                  )}

                  {req.status !== 'ignoree' && req.status !== 'traitee' && (
                    <button
                      type="button"
                      onClick={() => void handleStatus(req.id, 'ignoree')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.14] px-3 text-xs text-[#9FB3D1] hover:text-white"
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                      <span>Ignorer</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
