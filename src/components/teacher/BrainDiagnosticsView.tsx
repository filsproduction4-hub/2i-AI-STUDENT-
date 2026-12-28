import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  RefreshCw,
  Search,
} from 'lucide-react';
import { teacherClient } from '../../services/teacherClient';
import type {
  BrainDiagnosticsStatus,
  BrainSearchTestResult,
  TechnicalErrorLogRecord,
} from '../../types';

interface BrainDiagnosticsViewProps {
  onNotice: (msg: string) => void;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Jamais';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('fr-FR');
}

export function BrainDiagnosticsView({ onNotice }: BrainDiagnosticsViewProps) {
  const [status, setStatus] = useState<BrainDiagnosticsStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Live search verification tool
  const [testQuery, setTestQuery] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<BrainSearchTestResult | null>(null);
  const [errorLogs, setErrorLogs] = useState<TechnicalErrorLogRecord[]>([]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, logsRes] = await Promise.all([
        teacherClient.getBrainStatus(),
        teacherClient.getErrorLogs(50).catch(() => ({ logs: [] })),
      ]);
      setStatus(data);
      setErrorLogs(logsRes.logs ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger le diagnostic.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleReindex = async (itemId?: string) => {
    setBusyId(itemId ?? '__all__');
    setError(null);
    try {
      await teacherClient.reindexBrain(itemId);
      onNotice(
        itemId
          ? 'Connaissance réindexée avec succès.'
          : 'Index central entièrement reconstruit et synchronisé.',
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de la réindexation.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTestSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testQuery.trim()) return;
    setTesting(true);
    setError(null);
    try {
      const res = await teacherClient.testBrainSearch(testQuery.trim());
      setTestResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du test de recherche.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">État du cerveau pédagogique</h2>
          <p className="mt-0.5 text-xs text-[#9FB3D1]">
            Diagnostic temps réel de la source unique de vérité, du moteur de recherche et de l’indexation des fiches publiées.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.12] bg-[#0B2348] px-3.5 text-xs font-medium text-[#C3D1E6] hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </button>
          <button
            type="button"
            disabled={busyId === '__all__'}
            onClick={() => void handleReindex()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FFD700] px-4 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D] disabled:opacity-50"
          >
            <Database className="h-3.5 w-3.5" /> Tout réindexer
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {loading || !status ? (
        <div className="h-32 animate-pulse rounded-2xl bg-[#0B2348]/70" />
      ) : (
        <>
          {/* Indicators */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4">
              <div className="text-xs text-[#9FB3D1]">Total connaissances</div>
              <div className="mt-1 text-2xl font-bold text-white tabular-nums">
                {status.totalKnowledge}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4">
              <div className="text-xs text-[#9FB3D1]">Publiées</div>
              <div className="mt-1 text-2xl font-bold text-[#FFD700] tabular-nums">
                {status.publishedCount}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4">
              <div className="text-xs text-[#9FB3D1]">Indexées</div>
              <div className="mt-1 text-2xl font-bold text-emerald-300 tabular-nums">
                {status.indexedCount}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4">
              <div className="text-xs text-[#9FB3D1]">Non indexées</div>
              <div
                className={`mt-1 text-2xl font-bold tabular-nums ${
                  status.nonIndexedCount > 0 ? 'text-red-300' : 'text-[#9FB3D1]'
                }`}
              >
                {status.nonIndexedCount}
              </div>
            </div>
          </div>

          {/* Technical status summary */}
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 text-xs sm:grid-cols-2 sm:p-5">
            <div>
              <span className="text-[#9FB3D1]">État du moteur : </span>
              <span
                className={
                  status.engineStatus === 'operational'
                    ? 'font-semibold text-emerald-300'
                    : 'font-semibold text-red-300'
                }
              >
                {status.engineStatus === 'operational' ? 'Opérationnel' : 'Dégradé'}
              </span>
            </div>
            <div>
              <span className="text-[#9FB3D1]">Mode de recherche : </span>
              <span className="font-mono text-white">{status.searchMode}</span>
            </div>
            <div>
              <span className="text-[#9FB3D1]">Dernière publication : </span>
              <span className="text-white">{formatDateTime(status.lastPublicationAt)}</span>
            </div>
            <div>
              <span className="text-[#9FB3D1]">Dernière synchronisation : </span>
              <span className="text-white">{formatDateTime(status.lastSyncAt)}</span>
            </div>
            <div>
              <span className="text-[#9FB3D1]">Version cache index : </span>
              <span className="font-mono text-[#FFD700]">v{status.queryCacheVersion}</span>
            </div>
            <div>
              <span className="text-[#9FB3D1]">Base centrale : </span>
              <span className="font-mono text-white">{status.storageBackend}</span>
            </div>
          </div>

          {/* Errors */}
          {status.errors.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-red-400/30 bg-red-500/10 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-red-200">
                <AlertTriangle className="h-4 w-4" />
                <span>Erreurs d’indexation détectées ({status.errors.length})</span>
              </div>
              {status.errors.map((err) => (
                <div key={err.itemId} className="text-xs text-red-100">
                  <span className="font-mono">{err.code}</span> — {err.title} : {err.message}
                </div>
              ))}
            </div>
          )}

          {/* Live Chat Accessibility Test Tool */}
          <form
            onSubmit={handleTestSearch}
            className="space-y-4 rounded-2xl border border-[#FFD700]/25 bg-[#0B2348] p-4 sm:p-5"
          >
            <div>
              <h3 className="text-sm font-semibold text-[#FFD700]">
                Tester l’accessibilité au chat
              </h3>
              <p className="mt-0.5 text-xs text-[#9FB3D1]">
                Interroge exactement le même moteur que l’assistant étudiant pour vérifier qu’une fiche est retrouvée et citer sa source officielle.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9FB3D1]" />
                <input
                  type="text"
                  value={testQuery}
                  onChange={(e) => setTestQuery(e.target.value)}
                  placeholder="Ex. : C'est quoi la banque ?"
                  className="min-h-[44px] w-full rounded-xl border border-white/[0.14] bg-[#061735] pr-4 pl-10 text-sm text-white placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={testing || !testQuery.trim()}
                className="min-h-[44px] shrink-0 rounded-xl bg-[#FFD700] px-5 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D] disabled:opacity-50"
              >
                {testing ? 'Vérification...' : 'Tester le chat'}
              </button>
            </div>

            {testResult && (
              <div className="space-y-3 rounded-xl border border-white/[0.1] bg-[#061735] p-4 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="flex items-center gap-1.5 font-semibold">
                    {testResult.accessibleToChat ? (
                      <span className="text-emerald-300">Accessible au chat</span>
                    ) : (
                      <span className="text-red-300">Non retrouvée ({testResult.coverage})</span>
                    )}
                  </span>
                  <span className="text-[#9FB3D1]">
                    Domaine : <span className="text-white">{testResult.detectedDomainName || 'aucun'}</span>
                  </span>
                  <span className="text-[#9FB3D1]">
                    Catégorie : <span className="font-mono text-white">{testResult.questionCategory}</span>
                  </span>
                </div>

                {testResult.matches.length > 0 && (
                  <div className="space-y-2 border-t border-white/[0.08] pt-2">
                    {testResult.matches.map((m) => {
                      const cit = testResult.citations.find((c) => c.id === m.id);
                      return (
                        <div
                          key={m.id}
                          className="rounded-lg border border-white/[0.08] bg-[#0B2348]/70 p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-white">
                              <span className="font-mono text-[#FFD700]">{m.code}</span> — {m.title}
                            </span>
                            <span className="font-mono text-[#FFD700]">score {m.score}</span>
                          </div>
                          {m.matchedReasons.length > 0 && (
                            <p className="mt-1 text-[#9FB3D1]">
                              Raisons : {m.matchedReasons.join(' · ')}
                            </p>
                          )}
                          {cit?.sourceAttribution && (
                            <p className="mt-1 font-mono text-[11px] text-emerald-300">
                              {cit.sourceAttribution}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </form>

          {/* Published items indexing table */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-white">
              Connaissances publiées ({status.publishedItems.length})
            </h3>
            {status.publishedItems.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <span className="font-mono text-[#FFD700]">{item.code}</span>
                    <span className="text-sm font-semibold text-white">{item.title}</span>
                    <span className="text-[#9FB3D1]">v{item.version}</span>
                    {item.indexingStatus === 'indexed' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Indexée
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-300">
                        <AlertTriangle className="h-3.5 w-3.5" /> {item.indexingStatus}
                      </span>
                    )}
                  </div>
                  <p className="text-[#9FB3D1]">
                    Auteur : {item.author}
                    {item.moderatorName ? ` · Modérateur : ${item.moderatorName}` : ' · Modérateur non renseigné'}
                    {item.publishedAt ? ` · Publiée : ${formatDateTime(item.publishedAt)}` : ''}
                  </p>
                  {item.indexingError && (
                    <p className="text-red-200">{item.indexingError}</p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void handleReindex(item.id)}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-white/[0.14] bg-[#061735] px-3 text-xs text-white hover:border-[#FFD700]/50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busyId === item.id ? 'animate-spin' : ''}`} />
                  <span>Réindexer</span>
                </button>
              </div>
            ))}
          </div>

          {/* Server technical error logs (redacted) */}
          <div className="space-y-3 rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                Journaux techniques serveur ({errorLogs.length})
              </h3>
              <span className="text-[11px] text-[#9FB3D1]">
                Clés API, jetons et mots de passe masqués automatiquement
              </span>
            </div>
            {errorLogs.length === 0 ? (
              <p className="text-xs text-[#9FB3D1]">
                Aucune erreur technique récente enregistrée.
              </p>
            ) : (
              <div className="space-y-2">
                {errorLogs.slice(0, 20).map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-white/[0.08] bg-[#061735] p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono font-semibold text-red-300">
                        {log.errorType}
                      </span>
                      <span className="font-mono text-[#FFD700]">
                        HTTP {log.httpStatus}
                      </span>
                      <span className="font-mono text-white">{log.endpoint}</span>
                      <span className="text-[#9FB3D1]">
                        Étape : <span className="text-white">{log.step}</span>
                      </span>
                      <span className="ml-auto text-[11px] text-[#9FB3D1]">
                        {formatDateTime(log.timestamp)}
                      </span>
                    </div>
                    <p className="mt-1 break-words text-[#C3D1E6]">{log.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
