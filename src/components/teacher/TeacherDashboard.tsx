import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BookOpenCheck,
  Clock,
  FileText,
  FolderTree,
  HelpCircle,
  Library,
  RefreshCw,
  Users,
} from 'lucide-react';
import { teacherClient } from '../../services/teacherClient';
import type { TeacherDashboardStats } from '../../types';

interface TeacherDashboardProps {
  onNavigateTab: (tab: string) => void;
}

export function TeacherDashboard({ onNavigateTab }: TeacherDashboardProps) {
  const [stats, setStats] = useState<TeacherDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await teacherClient.getDashboard();
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les indicateurs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-2xl border border-white/[0.08] bg-[#0B2348]/70"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="rounded-2xl border border-red-400/30 bg-red-500/10 p-5 text-sm text-red-200">
        <p className="mb-3">{error ?? 'Données indisponibles.'}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="min-h-[44px] rounded-xl bg-[#0B2348] px-4 text-xs font-semibold text-white hover:bg-[#123163]"
        >
          Réessayer
        </button>
      </div>
    );
  }

  const { indicators } = stats;
  const kpis = [
    {
      label: 'Connaissances totales',
      value: indicators.totalKnowledge,
      icon: Library,
      accent: 'text-white',
      target: 'validation',
    },
    {
      label: 'Validées et publiées',
      value: indicators.validatedKnowledge,
      icon: BookOpenCheck,
      accent: 'text-emerald-300',
      target: 'validation',
    },
    {
      label: 'En attente de validation',
      value: indicators.pendingKnowledge,
      icon: Clock,
      accent: 'text-[#FFD700]',
      target: 'validation',
    },
    {
      label: 'Enseignants actifs',
      value: indicators.activeTeachers,
      icon: Users,
      accent: 'text-[#FFD700]',
      target: 'teachers',
    },
    {
      label: 'Domaines disponibles',
      value: indicators.domainsCount,
      icon: FolderTree,
      accent: 'text-white',
      target: 'teachers',
    },
    {
      label: 'Documents importés',
      value: indicators.importedDocumentsCount,
      icon: FileText,
      accent: 'text-white',
      target: 'documents',
    },
    {
      label: 'Questions sans réponse',
      value: indicators.unansweredQuestionsCount,
      icon: HelpCircle,
      accent: indicators.unansweredQuestionsCount > 0 ? 'text-amber-300' : 'text-[#9FB3D1]',
      target: 'requests',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Tableau de bord pédagogique</h2>
          <p className="mt-0.5 text-xs text-[#9FB3D1]">
            Suivi en direct de la base de connaissances et des contributions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.12] bg-[#0B2348] px-3.5 text-xs font-medium text-[#C3D1E6] transition-colors hover:border-[#FFD700]/40 hover:text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Actualiser</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={() => onNavigateTab(kpi.target)}
              className="flex min-h-[96px] flex-col justify-between rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 text-left transition-colors hover:border-[#FFD700]/40"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs leading-snug text-[#9FB3D1]">{kpi.label}</span>
                <Icon className="h-4 w-4 shrink-0 text-[#FFD700]/80" aria-hidden="true" />
              </div>
              <div className={`text-2xl font-bold tabular-nums ${kpi.accent}`}>
                {kpi.value}
              </div>
            </button>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 sm:p-5">
          <h3 className="mb-1 text-sm font-semibold text-white">
            Évolution des connaissances
          </h3>
          <p className="mb-4 text-xs text-[#9FB3D1]">
            Cumul des fiches enregistrées et des fiches validées.
          </p>
          <div className="h-64 w-full">
            {stats.evolution.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#9FB3D1]">
                Aucune donnée d’évolution pour le moment.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={stats.evolution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="date" stroke="#9FB3D1" tick={{ fontSize: 11 }} />
                  <YAxis stroke="#9FB3D1" tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#061735',
                      borderColor: 'rgba(255,215,0,0.3)',
                      borderRadius: 12,
                      color: '#FFFFFF',
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey="total"
                    name="Total"
                    stroke="#9FB3D1"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="validees"
                    name="Validées"
                    stroke="#FFD700"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 sm:p-5">
          <h3 className="mb-1 text-sm font-semibold text-white">
            Répartition par domaine
          </h3>
          <p className="mb-4 text-xs text-[#9FB3D1]">
            Comparaison des statuts entre Banque, Finance et Assurance.
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.byDomain}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="name" stroke="#9FB3D1" tick={{ fontSize: 11 }} />
                <YAxis stroke="#9FB3D1" tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#061735',
                    borderColor: 'rgba(255,215,0,0.3)',
                    borderRadius: 12,
                    color: '#FFFFFF',
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="validees" name="Validées" fill="#FFD700" radius={[6, 6, 0, 0]} />
                <Bar dataKey="enAttente" name="En attente" fill="#60A5FA" radius={[6, 6, 0, 0]} />
                <Bar dataKey="brouillons" name="Brouillons" fill="#64748B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Honest storage notice */}
      <p className="text-xs leading-relaxed text-[#9FB3D1]/80">{stats.storageNotice}</p>
    </div>
  );
}
