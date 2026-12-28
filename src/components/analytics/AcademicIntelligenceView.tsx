import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle,
  CheckSquare,
  Clock,
  Download,
  FileText,
  HelpCircle,
  Info,
  Lightbulb,
  LineChart,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { intelligenceClient } from '../../services/intelligenceClient';
import type {
  ChapterIntelligence,
  DomainIntelligence,
  MasteryLevel,
  PageId,
  PedagogicalRecommendation,
  PersonalProgressStep,
  StudentAcademicIntelligence,
  StudentErrorItem,
  TeacherUser,
} from '../../types';

interface AcademicIntelligenceViewProps {
  currentUser: TeacherUser | null;
  onNavigatePage?: (page: PageId, param?: string) => void;
  onBackToChat?: () => void;
}

export const AcademicIntelligenceView: React.FC<AcademicIntelligenceViewProps> = ({
  currentUser,
  onNavigatePage,
  onBackToChat,
}) => {
  const [activeTab, setActiveTab] = useState<
    'overview' | 'domains' | 'errors' | 'recommendations' | 'plan' | 'report'
  >('overview');

  const [data, setData] = useState<StudentAcademicIntelligence | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDomainFilter, setSelectedDomainFilter] = useState<string>('all');
  const [showFormulaModal, setShowFormulaModal] = useState(false);
  const [customPlan, setCustomPlan] = useState<PersonalProgressStep[]>([]);

  useEffect(() => {
    void loadIntelligence();
  }, []);

  async function loadIntelligence() {
    setLoading(true);
    setError(null);
    try {
      const res = await intelligenceClient.getAcademicIntelligence();
      setData(res);
      setCustomPlan(res.progressPlan);
    } catch (err: any) {
      setError(err.message || 'Impossible de charger l’analyse académique.');
    } finally {
      setLoading(false);
    }
  }

  const handleTogglePlanStep = async (stepIndex: number) => {
    const updated = [...customPlan];
    updated[stepIndex] = {
      ...updated[stepIndex],
      completed: !updated[stepIndex].completed,
    };
    setCustomPlan(updated);
    try {
      await intelligenceClient.updateProgressPlan(updated);
    } catch {
      // offline silent fallback
    }
  };

  const getMasteryBadge = (level: MasteryLevel) => {
    switch (level) {
      case 'bien_maitrise':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
            <CheckCircle className="h-3 w-3" />
            Bien maîtrisé
          </span>
        );
      case 'en_cours':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 border border-sky-500/30 px-2.5 py-0.5 text-xs font-semibold text-sky-300">
            <Clock className="h-3 w-3" />
            En cours
          </span>
        );
      case 'a_renforcer':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 border border-red-500/30 px-2.5 py-0.5 text-xs font-semibold text-red-300">
            <AlertTriangle className="h-3 w-3" />
            À renforcer
          </span>
        );
      case 'a_decouvrir':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
            <HelpCircle className="h-3 w-3" />
            À découvrir
          </span>
        );
      case 'non_evalue':
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-700/50 border border-slate-600 px-2.5 py-0.5 text-xs font-semibold text-slate-400">
            Non évalué
          </span>
        );
    }
  };

  const filteredDomains = useMemo(() => {
    if (!data) return [];
    if (selectedDomainFilter === 'all') return data.domains;
    return data.domains.filter((d) => d.domainId === selectedDomainFilter);
  }, [data, selectedDomainFilter]);

  if (loading) {
    return (
      <div className="flex min-h-[400px] flex-col items-center justify-center p-8 text-center text-slate-300">
        <RefreshCw className="h-8 w-8 animate-spin text-[#FFD700] mb-3" />
        <p className="text-sm font-medium">Analyse intelligente de tes résultats en cours...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-center space-y-4">
          <AlertTriangle className="h-10 w-10 text-red-400 mx-auto" />
          <h2 className="text-lg font-bold text-white">Erreur de chargement</h2>
          <p className="text-sm text-red-200">{error || 'Données introuvables.'}</p>
          <button
            onClick={() => void loadIntelligence()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#FFD700] px-4 py-2 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header Banner */}
      <div className="bg-slate-900/90 border border-amber-500/30 rounded-2xl p-6 text-white shadow-xl backdrop-blur-md">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-amber-400 font-semibold text-xs tracking-wider uppercase">
                Intelligence Pédagogique
              </span>
              <span className="text-slate-400 text-xs">• 2i AI Student</span>
            </div>
            <h1 className="text-2xl font-bold font-serif text-amber-100 mt-1">
              Mon Analyse Académique & Performance
            </h1>
            <p className="text-slate-300 text-sm mt-1 max-w-2xl">
              Diagnostic objectif fondé sur tes exercices, examens et révisions réels. Détection des
              difficultés et plan d’action personnalisé.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowFormulaModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.15] bg-[#0B2348] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#FFD700]/60 transition"
            >
              <Info className="h-3.5 w-3.5 text-[#FFD700]" />
              Formule de maîtrise
            </button>
            <button
              onClick={() => void loadIntelligence()}
              aria-label="Actualiser les données"
              className="rounded-xl border border-white/[0.15] bg-[#0B2348] p-2 text-slate-300 hover:text-white transition"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex flex-wrap gap-2 mt-6 border-t border-white/[0.08] pt-4">
          {[
            { id: 'overview', label: 'Vue d’ensemble', icon: BarChart3 },
            { id: 'domains', label: 'Maîtrise par Domaine', icon: BookOpen },
            { id: 'errors', label: `Erreurs à corriger (${data.errorsToCorrect.length})`, icon: XCircle },
            { id: 'recommendations', label: `Recommandations (${data.recommendations.length})`, icon: Lightbulb },
            { id: 'plan', label: 'Plan de Progression', icon: Target },
            { id: 'report', label: 'Rapport & Tendance', icon: LineChart },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                  isActive
                    ? 'bg-[#FFD700] text-[#061735] shadow-lg shadow-[#FFD700]/20'
                    : 'bg-[#0B2348]/80 text-slate-300 hover:bg-[#0B2348] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pedagogical Alerts Bar */}
      {data.alerts.length > 0 && (
        <div className="space-y-2">
          {data.alerts.map((alert) => (
            <div
              key={alert.id}
              className={`rounded-xl border p-4 flex items-start gap-3 text-xs leading-relaxed ${
                alert.severity === 'warning'
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                  : alert.severity === 'success'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-sky-500/40 bg-sky-500/10 text-sky-200'
              }`}
            >
              {alert.severity === 'warning' ? (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
              ) : alert.severity === 'success' ? (
                <CheckCircle className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
              ) : (
                <Info className="h-4 w-4 shrink-0 mt-0.5 text-sky-400" />
              )}
              <div className="flex-1">
                <span className="font-bold mr-1.5">{alert.title} :</span>
                {alert.message}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 1: OVERVIEW */}
      {/* ============================================================== */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* KPI Cards Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-4">
              <span className="text-[11px] text-[#9FB3D1]">Exercices</span>
              <div className="text-2xl font-bold text-white mt-1">{data.kpis.totalExercises}</div>
              <span className="text-[10px] text-slate-400">réalisés</span>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-4">
              <span className="text-[11px] text-[#9FB3D1]">Examens</span>
              <div className="text-2xl font-bold text-white mt-1">{data.kpis.totalExams}</div>
              <span className="text-[10px] text-slate-400">passés</span>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-4">
              <span className="text-[11px] text-[#9FB3D1]">Moyenne Générale</span>
              <div className="text-2xl font-bold text-[#FFD700] mt-1">
                {data.kpis.averageScorePct !== null ? `${data.kpis.averageScorePct}%` : '—'}
              </div>
              <span className="text-[10px] text-slate-400">sur 100</span>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-4">
              <span className="text-[11px] text-[#9FB3D1]">Taux de Réussite</span>
              <div className="text-2xl font-bold text-emerald-300 mt-1">
                {data.kpis.successRatePct !== null ? `${data.kpis.successRatePct}%` : '—'}
              </div>
              <span className="text-[10px] text-slate-400">≥ 50%</span>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-4">
              <span className="text-[11px] text-[#9FB3D1]">Chapitres Étudiés</span>
              <div className="text-2xl font-bold text-white mt-1">
                {data.kpis.chaptersStudiedCount}
              </div>
              <span className="text-[10px] text-slate-400">abordés</span>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-4">
              <span className="text-[11px] text-[#9FB3D1]">Notions Maîtrisées</span>
              <div className="text-2xl font-bold text-emerald-400 mt-1">
                {data.kpis.notionsMasteredCount}
              </div>
              <span className="text-[10px] text-slate-400">≥ 3 succès</span>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-4">
              <span className="text-[11px] text-[#9FB3D1]">Temps Enregistré</span>
              <div className="text-2xl font-bold text-white mt-1">
                {data.kpis.estimatedTimeMinutes !== null
                  ? `${Math.floor(data.kpis.estimatedTimeMinutes / 60)}h${
                      data.kpis.estimatedTimeMinutes % 60
                    }m`
                  : '—'}
              </div>
              <span className="text-[10px] text-slate-400">d’activités</span>
            </div>
          </div>

          {/* Weekly Progression Chart & Difficulties Summary */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* SVG Weekly Evolution Chart */}
            <div className="lg:col-span-2 rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Évolution des Résultats (4 dernières semaines)
                  </h3>
                  <p className="text-xs text-[#9FB3D1]">
                    Moyenne hebdomadaire et volume d’évaluations complétées
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#FFD700]" />
                    <span className="text-[#C3D1E6]">Moyenne (%)</span>
                  </div>
                </div>
              </div>

              {/* Pure SVG Bar/Line Chart */}
              <div className="h-52 w-full pt-4">
                <svg viewBox="0 0 500 160" className="w-full h-full overflow-visible">
                  {/* Grid lines */}
                  {[0, 25, 50, 75, 100].map((v) => {
                    const y = 140 - (v * 120) / 100;
                    return (
                      <g key={v}>
                        <line x1="40" y1={y} x2="480" y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                        <text x="30" y={y + 3} textAnchor="end" fontSize="9" fill="#9FB3D1">
                          {v}%
                        </text>
                      </g>
                    );
                  })}

                  {/* Bars & Points */}
                  {data.kpis.weeklyTrend.map((wt, i) => {
                    const x = 90 + i * 110;
                    const val = wt.averageScorePct ?? 0;
                    const barHeight = (val * 120) / 100;
                    const y = 140 - barHeight;
                    return (
                      <g key={i}>
                        {/* Bar */}
                        <rect
                          x={x - 18}
                          y={y}
                          width="36"
                          height={barHeight}
                          rx="4"
                          fill={wt.averageScorePct !== null ? '#FFD700' : 'rgba(255,255,255,0.06)'}
                          fillOpacity={0.8}
                        />
                        {/* Value label */}
                        {wt.averageScorePct !== null && (
                          <text x={x} y={y - 6} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#FFD700">
                            {wt.averageScorePct}%
                          </text>
                        )}
                        {/* Evaluations count pill */}
                        <text x={x} y="155" textAnchor="middle" fontSize="10" fill="#9FB3D1">
                          {wt.weekLabel} ({wt.evaluationsCount} act.)
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Difficulties & Synthesis Box */}
            <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                Difficultés Détectées
              </h3>

              {data.difficulties.weakChapters.length === 0 ? (
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-xs text-emerald-200">
                  Aucun point critique identifié pour le moment. Tes résultats sont stables et bien maîtrisés !
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-[#9FB3D1]">
                    Chapitres nécessitant un renforcement ciblé :
                  </p>
                  {data.difficulties.weakChapters.slice(0, 3).map((wc) => (
                    <div
                      key={wc.chapter}
                      className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 space-y-1"
                    >
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-bold text-white truncate max-w-[170px]">{wc.chapter}</span>
                        <span className="font-semibold text-red-300">{wc.averageScorePct}% moy.</span>
                      </div>
                      <div className="text-[11px] text-[#9FB3D1]">
                        {wc.incorrectCount} erreur(s) sur {wc.evaluationsCount} test(s)
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {data.difficulties.problematicExerciseTypes.length > 0 && (
                <div className="pt-2 border-t border-white/[0.08]">
                  <span className="text-[11px] font-semibold text-[#FFD700] uppercase tracking-wider block mb-2">
                    Format de questions sensible
                  </span>
                  {data.difficulties.problematicExerciseTypes.slice(0, 2).map((pet) => (
                    <div key={pet.type} className="flex justify-between items-center text-xs text-slate-300 py-1">
                      <span>Type « {pet.type.toUpperCase()} »</span>
                      <span className="font-bold text-amber-300">{pet.errorRatePct}% d'erreurs</span>
                    </div>
                  ))}
                </div>
              )}

              {data.difficulties.insufficientDataNote && (
                <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-3 text-[11px] text-[#9FB3D1]">
                  ℹ️ {data.difficulties.insufficientDataNote}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: DOMAIN & CHAPTER MASTERY */}
      {/* ============================================================== */}
      {activeTab === 'domains' && (
        <div className="space-y-6">
          {/* Domain Filter Bar */}
          <div className="flex items-center gap-3 overflow-x-auto pb-2">
            <button
              onClick={() => setSelectedDomainFilter('all')}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                selectedDomainFilter === 'all'
                  ? 'bg-[#FFD700] text-[#061735]'
                  : 'bg-[#0B2348] text-[#9FB3D1] hover:text-white'
              }`}
            >
              Tous les domaines ({data.domains.length})
            </button>
            {data.domains.map((dom) => (
              <button
                key={dom.domainId}
                onClick={() => setSelectedDomainFilter(dom.domainId)}
                className={`whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                  selectedDomainFilter === dom.domainId
                    ? 'bg-[#FFD700] text-[#061735]'
                    : 'bg-[#0B2348] text-[#9FB3D1] hover:text-white'
                }`}
              >
                {dom.domainName}
              </button>
            ))}
          </div>

          {/* Domains Grid */}
          <div className="space-y-5">
            {filteredDomains.map((dom) => (
              <div
                key={dom.domainId}
                className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                  <div>
                    <h3 className="text-base font-bold text-white flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-[#FFD700]" />
                      {dom.domainName}
                    </h3>
                    <p className="text-xs text-[#9FB3D1] mt-0.5">
                      {dom.evaluationsCount} évaluations complétées · {dom.chapters.length} chapitres
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {getMasteryBadge(dom.masteryLevel)}
                    <div className="rounded-xl border border-white/[0.1] bg-[#061735] px-3 py-1.5 text-right">
                      <span className="text-[10px] text-[#9FB3D1] block">Indice de Maîtrise</span>
                      <span className="text-sm font-bold text-[#FFD700]">{dom.masteryIndex} / 100</span>
                    </div>
                  </div>
                </div>

                {/* Chapters Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.06] text-[#9FB3D1]">
                        <th className="py-2 pr-4 font-medium">Chapitre</th>
                        <th className="py-2 pr-4 font-medium">Évaluations</th>
                        <th className="py-2 pr-4 font-medium">Bonnes / Erreurs</th>
                        <th className="py-2 pr-4 font-medium">Moyenne</th>
                        <th className="py-2 pr-4 font-medium">Dynamique</th>
                        <th className="py-2 pr-4 font-medium">Statut de Maîtrise</th>
                        <th className="py-2 text-right font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.04]">
                      {dom.chapters.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-4 text-center text-[#9FB3D1]">
                            Aucune évaluation sur ce domaine pour le moment.
                          </td>
                        </tr>
                      ) : (
                        dom.chapters.map((chap) => (
                          <tr key={chap.chapter} className="hover:bg-white/[0.02]">
                            <td className="py-3 pr-4 font-semibold text-white">{chap.chapter}</td>
                            <td className="py-3 pr-4 text-[#C3D1E6]">{chap.evaluationsCount}</td>
                            <td className="py-3 pr-4 text-xs">
                              <span className="text-emerald-300">{chap.correctCount}</span>
                              <span className="text-slate-500"> / </span>
                              <span className="text-red-300">{chap.incorrectCount}</span>
                            </td>
                            <td className="py-3 pr-4 font-bold text-[#FFD700]">
                              {chap.averageScorePct !== null ? `${chap.averageScorePct}%` : '—'}
                            </td>
                            <td className="py-3 pr-4">
                              {chap.trend === 'progression' ? (
                                <span className="inline-flex items-center gap-1 text-emerald-300">
                                  <TrendingUp className="h-3.5 w-3.5" /> En hausse
                                </span>
                              ) : chap.trend === 'regress' ? (
                                <span className="inline-flex items-center gap-1 text-red-300">
                                  <TrendingDown className="h-3.5 w-3.5" /> En baisse
                                </span>
                              ) : chap.trend === 'stable' ? (
                                <span className="text-slate-400">Stable</span>
                              ) : (
                                <span className="text-slate-500">Données limitées</span>
                              )}
                            </td>
                            <td className="py-3 pr-4">{getMasteryBadge(chap.masteryLevel)}</td>
                            <td className="py-3 text-right">
                              <button
                                onClick={() => onNavigatePage?.('revisions', dom.domainId)}
                                className="inline-flex items-center gap-1 text-xs text-[#FFD700] hover:underline"
                              >
                                Réviser
                                <ArrowRight className="h-3 w-3" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 3: ERRORS TO CORRECT */}
      {/* ============================================================== */}
      {activeTab === 'errors' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <XCircle className="h-4 w-4 text-red-400" />
              Mes Erreurs à Corriger ({data.errorsToCorrect.length})
            </h3>
            <p className="text-xs text-[#9FB3D1] mt-1">
              Retrouve l’ensemble de tes réponses inexactes pour comprendre tes fautes, relire la
              correction officielle et transformer chaque erreur en tremplin d’apprentissage.
            </p>
          </div>

          {data.errorsToCorrect.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-12 text-center text-slate-400 text-sm">
              <CheckCircle className="h-10 w-10 text-emerald-400 mx-auto mb-3" />
              Félicitations ! Aucune erreur enregistrée à corriger pour le moment.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {data.errorsToCorrect.map((errItem) => (
                <div
                  key={errItem.id}
                  className="rounded-2xl border border-red-500/20 bg-[#0B2348] p-5 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-[#9FB3D1]">
                      <span className="font-semibold text-amber-300">
                        {errItem.domainName} · {errItem.chapter}
                      </span>
                      <span>{new Date(errItem.failedAt).toLocaleDateString()}</span>
                    </div>

                    <h4 className="font-semibold text-sm text-white">{errItem.question}</h4>

                    <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 text-xs">
                      <span className="font-bold text-red-300 block mb-0.5">Ta réponse :</span>
                      <p className="text-red-100">{errItem.studentAnswer || '(Vide / non répondu)'}</p>
                    </div>

                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs">
                      <span className="font-bold text-emerald-300 block mb-0.5">Réponse attendue :</span>
                      <p className="text-emerald-100">{errItem.expectedAnswer}</p>
                    </div>

                    {errItem.explanation && (
                      <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-2.5 text-xs text-[#C3D1E6]">
                        <span className="font-bold text-[#FFD700] block mb-0.5">Explication pédagogique :</span>
                        <p>{errItem.explanation}</p>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">
                      Source : Référentiel pédagogique validé
                    </span>
                    <button
                      onClick={() => onNavigatePage?.('revisions', errItem.domainId)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFD700] px-3 py-1.5 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Réviser la notion
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 4: GROUNDED RECOMMENDATIONS */}
      {/* ============================================================== */}
      {activeTab === 'recommendations' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-[#FFD700]" />
              Recommandations Pédagogiques Personnalisées
            </h3>
            <p className="text-xs text-[#9FB3D1] mt-1">
              Chaque recommandation est directement étayée par tes résultats d’évaluations réels et
              s’appuie exclusivement sur les cours validés par l’équipe enseignante.
            </p>
          </div>

          {data.recommendations.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-12 text-center text-slate-400 text-sm">
              <Award className="h-10 w-10 text-[#FFD700] mx-auto mb-3" />
              Toutes les notions étudiées sont actuellement bien maîtrisées. Continue tes révisions
              régulières !
            </div>
          ) : (
            <div className="space-y-4">
              {data.recommendations.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-2xl border border-[#FFD700]/30 bg-[#0B2348] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-2 max-w-3xl">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          rec.priority === 'haute'
                            ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        Priorité {rec.priority}
                      </span>
                      <span className="text-xs text-[#9FB3D1]">
                        {rec.domainName} · {rec.chapter}
                      </span>
                    </div>

                    <h4 className="text-base font-bold text-white">{rec.title}</h4>
                    <p className="text-xs text-[#C3D1E6] leading-relaxed">{rec.rationale}</p>

                    {rec.sourceAttribution && (
                      <div className="text-[11px] text-amber-200/90 font-mono">
                        {rec.sourceAttribution}
                      </div>
                    )}
                  </div>

                  <div className="shrink-0">
                    <button
                      onClick={() => onNavigatePage?.(rec.actionTarget.page as PageId, rec.actionTarget.param)}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#FFD700] px-4 py-2.5 text-xs font-bold text-[#061735] hover:bg-[#FFE44D] shadow-lg shadow-[#FFD700]/15"
                    >
                      <span>Appliquer la recommandation</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 5: PROGRESS PLAN */}
      {/* ============================================================== */}
      {activeTab === 'plan' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-5">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Target className="h-4 w-4 text-[#FFD700]" />
              Mon Plan de Progression Personnalisé (5 Jours)
            </h3>
            <p className="text-xs text-[#9FB3D1] mt-1">
              Un programme structuré étape par étape adapté à tes faiblesses actuelles. Coche chaque
              étape réalisée pour suivre ton avancée à ton propre rythme.
            </p>
          </div>

          <div className="space-y-3">
            {customPlan.map((step, idx) => (
              <div
                key={step.day}
                onClick={() => void handleTogglePlanStep(idx)}
                className={`rounded-2xl border p-4 flex items-start gap-4 cursor-pointer transition ${
                  step.completed
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-white'
                    : 'border-white/[0.1] bg-[#0B2348] text-white hover:border-[#FFD700]/40'
                }`}
              >
                <div className="mt-0.5">
                  {step.completed ? (
                    <CheckSquare className="h-5 w-5 text-emerald-400" />
                  ) : (
                    <div className="h-5 w-5 rounded border border-white/[0.3] hover:border-[#FFD700]" />
                  )}
                </div>

                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-bold ${
                        step.completed ? 'line-through text-slate-400' : 'text-[#FFD700]'
                      }`}
                    >
                      {step.label}
                    </span>
                    <span className="text-[11px] text-slate-400 uppercase tracking-wider">
                      {step.type}
                    </span>
                  </div>
                  <p
                    className={`text-sm font-medium ${
                      step.completed ? 'line-through text-slate-400' : 'text-slate-200'
                    }`}
                  >
                    {step.objective}
                  </p>
                  <span className="text-xs text-[#9FB3D1] block mt-1">
                    Cible : {step.chapter}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 6: REPORT & PREDICTIVE TREND */}
      {/* ============================================================== */}
      {activeTab === 'report' && (
        <div className="space-y-6">
          {/* Predictive Trend Box */}
          <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <LineChart className="h-4 w-4 text-[#FFD700]" />
                Analyse Prévisionnelle de Progression
              </h3>
              <span className="text-xs text-[#9FB3D1]">Modèle de régression sur données réelles</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-4 text-center">
                <span className="text-xs text-[#9FB3D1] block">Tendance Estimée</span>
                <span className="text-xl font-bold text-white mt-1 inline-flex items-center gap-1.5">
                  {data.predictiveTrend.trendDirection === 'hausse' ? (
                    <>
                      <TrendingUp className="h-4 w-4 text-emerald-400" />
                      <span className="text-emerald-300">En hausse</span>
                    </>
                  ) : data.predictiveTrend.trendDirection === 'baisse' ? (
                    <>
                      <TrendingDown className="h-4 w-4 text-red-400" />
                      <span className="text-red-300">En baisse</span>
                    </>
                  ) : data.predictiveTrend.trendDirection === 'stable' ? (
                    <span className="text-amber-300">Stable</span>
                  ) : (
                    <span className="text-slate-400">Indéterminée</span>
                  )}
                </span>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-4 text-center">
                <span className="text-xs text-[#9FB3D1] block">Projection Prochaine Évaluation</span>
                <span className="text-xl font-bold text-[#FFD700] mt-1 block">
                  {data.predictiveTrend.projectedNextScorePct !== null
                    ? `${data.predictiveTrend.projectedNextScorePct}%`
                    : 'N/A'}
                </span>
                <span className="text-[10px] text-slate-400">valeur indicative</span>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-4 text-center">
                <span className="text-xs text-[#9FB3D1] block">Indice de Confiance Statistique</span>
                <span className="text-xl font-bold text-emerald-300 mt-1 block">
                  {data.predictiveTrend.confidenceScorePct}%
                </span>
                <span className="text-[10px] text-slate-400">
                  {data.predictiveTrend.dataPointsCount} évaluations analysées
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-200 leading-relaxed">
              <strong>Avertissement pédagogique :</strong> {data.predictiveTrend.disclaimer}
            </div>
          </div>

          {/* Printable Individual Report Summary */}
          <div className="rounded-2xl border border-white/[0.1] bg-[#0B2348] p-6 space-y-5">
            <div className="flex justify-between items-center border-b border-white/[0.08] pb-4">
              <div>
                <h3 className="text-base font-bold text-white">
                  Rapport Académique Individuel de Synthèse
                </h3>
                <span className="text-xs text-[#9FB3D1]">
                  Dossier de l’étudiant : {data.studentName}
                </span>
              </div>
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.15] bg-[#061735] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#FFD700]"
              >
                <Download className="h-3.5 w-3.5 text-[#FFD700]" />
                Imprimer le rapport
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div className="p-3 bg-[#061735] rounded-xl">
                <span className="text-[#9FB3D1] block">Moyenne globale</span>
                <span className="text-base font-bold text-white">{data.kpis.averageScorePct ?? '—'}%</span>
              </div>
              <div className="p-3 bg-[#061735] rounded-xl">
                <span className="text-[#9FB3D1] block">Taux de succès</span>
                <span className="text-base font-bold text-emerald-300">{data.kpis.successRatePct ?? '—'}%</span>
              </div>
              <div className="p-3 bg-[#061735] rounded-xl">
                <span className="text-[#9FB3D1] block">Chapitres étudiés</span>
                <span className="text-base font-bold text-white">{data.kpis.chaptersStudiedCount}</span>
              </div>
              <div className="p-3 bg-[#061735] rounded-xl">
                <span className="text-[#9FB3D1] block">Notions maîtrisées</span>
                <span className="text-base font-bold text-emerald-400">{data.kpis.notionsMasteredCount}</span>
              </div>
            </div>

            <div className="space-y-2 text-xs text-[#C3D1E6]">
              <span className="font-bold text-white">Méthode de calcul et transparence :</span>
              <p>{data.masteryFormulaDescription}</p>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Mastery Formula Explained */}
      {showFormulaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-white/[0.15] bg-[#0B2348] p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-white/[0.08] pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Info className="h-4 w-4 text-[#FFD700]" />
                Méthode de Calcul de l’Indice de Maîtrise
              </h3>
              <button
                onClick={() => setShowFormulaModal(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs text-[#C3D1E6] leading-relaxed">
              <p>
                Afin de garantir une fiabilité pédagogique totale sans extrapolation erronée, l’indice
                de maîtrise (0 à 100) est déterminé selon la formule pondérée suivante :
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-white">
                <li>
                  <strong className="text-[#FFD700]">60% — Performance mesurée :</strong> moyenne des notes
                  obtenues aux exercices et examens corrigés (les évaluations en attente sont exclues).
                </li>
                <li>
                  <strong className="text-[#FFD700]">20% — Volume et répétition :</strong> validation de
                  la régularité (au moins 3 évaluations réussies sont requises pour qualifier une notion de
                  « Bien maîtrisée »).
                </li>
                <li>
                  <strong className="text-[#FFD700]">20% — Dynamique récente :</strong> bonus accordé en
                  cas de progression mesurable entre les premières et les dernières tentatives.
                </li>
              </ul>
              <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-3 text-[11px] text-amber-200">
                ⚠️ Règle stricte anti-slop : Une notion n’est <strong>jamais</strong> considérée comme
                maîtrisée sur la base d’une seule réponse correcte isolée.
              </div>
            </div>

            <button
              onClick={() => setShowFormulaModal(false)}
              className="w-full rounded-xl bg-[#FFD700] py-2 text-xs font-bold text-[#061735] hover:bg-[#FFE44D]"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
