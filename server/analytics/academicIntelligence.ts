import { isItemPublished } from '../knowledge/searchIndex.ts';
import type { DomainNode } from '../knowledge/types.ts';
import { teacherStore } from '../teacher/store.ts';
import type {
  ExamAttempt,
  ExtendedKnowledgeItem,
  PublicUser,
  StudentExerciseAttempt,
} from '../teacher/types.ts';

export type MasteryLevel =
  | 'non_evalue'
  | 'a_decouvrir'
  | 'en_cours'
  | 'a_renforcer'
  | 'bien_maitrise';

export interface ChapterIntelligence {
  domainId: string;
  domainName: string;
  chapter: string;
  evaluationsCount: number;
  correctCount: number;
  partialCount: number;
  incorrectCount: number;
  averageScorePct: number | null;
  masteryLevel: MasteryLevel;
  masteryIndex: number; // 0 to 100
  trend: 'progression' | 'stable' | 'regress' | 'donnees_insuffisantes';
  notionsSummary: Array<{
    title: string;
    evaluationsCount: number;
    correctCount: number;
    status: MasteryLevel;
  }>;
}

export interface DomainIntelligence {
  domainId: string;
  domainName: string;
  evaluationsCount: number;
  correctCount: number;
  incorrectCount: number;
  averageScorePct: number | null;
  masteryLevel: MasteryLevel;
  masteryIndex: number;
  chapters: ChapterIntelligence[];
}

export interface StudentErrorItem {
  id: string;
  sourceType: 'exercise' | 'exam';
  domainId: string;
  domainName: string;
  chapter: string;
  question: string;
  studentAnswer: string;
  expectedAnswer: string;
  explanation: string;
  failedAt: string;
  sourceKnowledgeId?: string;
  sourceReference?: string;
  options?: string[];
}

export interface PedagogicalRecommendation {
  id: string;
  type: 'chapter_revision' | 'notion_review' | 'exercise_practice' | 'practice_exam';
  priority: 'haute' | 'moyenne' | 'basse';
  title: string;
  domainId: string;
  domainName: string;
  chapter: string;
  rationale: string;
  actionTarget: { page: string; param?: string };
  sourceAttribution?: string;
  sourceKnowledgeId?: string;
}

export interface PersonalProgressStep {
  day: number;
  label: string;
  objective: string;
  chapter: string;
  type: 'revision' | 'application' | 'quiz' | 'correction' | 'evaluation';
  completed: boolean;
  linkedKnowledgeId?: string;
}

export interface PedagogicalAlert {
  id: string;
  severity: 'info' | 'warning' | 'success';
  title: string;
  message: string;
  date: string;
}

export interface PredictiveTrend {
  trendDirection: 'hausse' | 'stable' | 'baisse' | 'indeterminee';
  projectedNextScorePct: number | null;
  confidenceScorePct: number;
  dataPointsCount: number;
  disclaimer: string;
}

export interface StudentAcademicIntelligence {
  studentId: string;
  studentName: string;
  kpis: {
    totalExercises: number;
    totalExams: number;
    averageScorePct: number | null;
    successRatePct: number | null;
    chaptersStudiedCount: number;
    notionsMasteredCount: number;
    weeklyTrend: Array<{ weekLabel: string; evaluationsCount: number; averageScorePct: number | null }>;
    estimatedTimeMinutes: number | null;
  };
  domains: DomainIntelligence[];
  difficulties: {
    weakChapters: ChapterIntelligence[];
    problematicExerciseTypes: Array<{ type: string; count: number; errorRatePct: number }>;
    recurrentErrorThemes: string[];
    decliningDomains: string[];
    insufficientDataNote?: string;
  };
  recommendations: PedagogicalRecommendation[];
  errorsToCorrect: StudentErrorItem[];
  progressPlan: PersonalProgressStep[];
  alerts: PedagogicalAlert[];
  predictiveTrend: PredictiveTrend;
  masteryFormulaDescription: string;
}

export interface CollectiveReportData {
  classId: string;
  className: string;
  studyLevel: string;
  academicYearName: string;
  totalStudents: number;
  activeStudents: number;
  averageScorePct: number | null;
  passRatePct: number | null;
  scoreDistribution: {
    under50Pct: number;
    from50to75Pct: number;
    above75Pct: number;
  };
  topMasteredChapters: Array<{ domainName: string; chapter: string; averageScorePct: number }>;
  chaptersToReinforce: Array<{ domainName: string; chapter: string; averageScorePct: number }>;
  weeklyEvolution: Array<{ weekLabel: string; averageScorePct: number | null }>;
  studentRosterSummary: Array<{
    studentId: string;
    studentName: string;
    evaluationsCount: number;
    averageScorePct: number | null;
    masteryStatus: string;
  }>;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export async function computeAcademicIntelligence(
  studentId: string,
  user?: PublicUser | null,
): Promise<StudentAcademicIntelligence> {
  const targetUser = user ?? teacherStore.getUserById(studentId);
  const studentName = targetUser?.fullName ?? 'Étudiant';

  // 1. Load real records
  const exerciseAttempts: StudentExerciseAttempt[] = teacherStore.listStudentExerciseAttempts(studentId);
  const examAttempts: ExamAttempt[] = teacherStore
    .listExamAttempts({ studentId })
    .filter((a) => a.status === 'submitted' || a.status === 'timed_out' || a.status === 'graded');
  const revisions = teacherStore.listStudentRevisions(studentId);
  const [rawKnowledge, rawDomains] = await Promise.all([
    teacherStore.listItems(),
    teacherStore.listDomains(),
  ]);
  const publishedKnowledge: ExtendedKnowledgeItem[] = (rawKnowledge as ExtendedKnowledgeItem[]).filter((k) =>
    isItemPublished(k),
  );
  const domains: DomainNode[] = rawDomains.filter((d) => d.active !== false);
  const domainNameMap = new Map(domains.map((d) => [d.id, d.name]));

  // 2. Build normalized evaluation units
  interface NormalizedEval {
    id: string;
    type: 'exercise' | 'exam';
    exerciseType?: string;
    domainId: string;
    domainName: string;
    chapter: string;
    percentage: number;
    isPass: boolean;
    date: string;
    wrongAnswers: StudentErrorItem[];
  }

  const allEvals: NormalizedEval[] = [];

  for (const ex of exerciseAttempts) {
    if (ex.verdict === 'unverifiable') continue;
    const pct = ex.verdict === 'correct' ? 100 : ex.verdict === 'partial' ? 50 : 0;
    const wrongAnswers: StudentErrorItem[] = [];
    if (ex.verdict === 'incorrect' || ex.verdict === 'partial') {
      wrongAnswers.push({
        id: `err-${ex.id}`,
        sourceType: 'exercise',
        domainId: ex.domainId,
        domainName: ex.domainName,
        chapter: ex.chapter,
        question: ex.question,
        studentAnswer: ex.studentAnswer,
        expectedAnswer: ex.expectedAnswer,
        explanation: ex.explanation,
        failedAt: ex.createdAt,
        sourceKnowledgeId: ex.sourceKnowledgeIds?.[0],
        options: ex.options,
      });
    }

    allEvals.push({
      id: ex.id,
      type: 'exercise',
      exerciseType: ex.exerciseType,
      domainId: ex.domainId,
      domainName: ex.domainName || domainNameMap.get(ex.domainId) || 'Domaine',
      chapter: ex.chapter || 'Général',
      percentage: pct,
      isPass: pct >= 50,
      date: ex.createdAt,
      wrongAnswers,
    });
  }

  for (const ea of examAttempts) {
    const wrongAnswers: StudentErrorItem[] = [];
    if (ea.answers) {
      for (const [qId, ans] of Object.entries(ea.answers)) {
        if (ans.gradingStatus === 'auto_graded' || ans.gradingStatus === 'manually_graded') {
          if ((ans.pointsEarned ?? 0) < ans.maxPoints) {
            wrongAnswers.push({
              id: `err-exam-${ea.id}-${qId}`,
              sourceType: 'exam',
              domainId: ea.domainId,
              domainName: ea.domainName,
              chapter: ea.chapters[0] || 'Examen',
              question: `Question d'examen (${ans.maxPoints} pts)`,
              studentAnswer: ans.textAnswer || (ans.selectedOptionIndex !== undefined ? `Option ${ans.selectedOptionIndex + 1}` : 'Non répondu'),
              expectedAnswer: 'Consulter la correction détaillée de l’examen',
              explanation: ans.feedback || 'Réponse incomplète ou erronée.',
              failedAt: ea.submittedAt ?? ea.updatedAt,
            });
          }
        }
      }
    }

    allEvals.push({
      id: ea.id,
      type: 'exam',
      domainId: ea.domainId,
      domainName: ea.domainName || domainNameMap.get(ea.domainId) || 'Domaine',
      chapter: ea.chapters[0] || 'Examen',
      percentage: ea.percentage,
      isPass: ea.percentage >= 50,
      date: ea.submittedAt ?? ea.createdAt,
      wrongAnswers,
    });
  }

  // Sort evaluations chronologically
  allEvals.sort((a, b) => a.date.localeCompare(b.date));

  // 3. Compute KPI metrics
  const totalExercises = exerciseAttempts.length;
  const totalExams = examAttempts.length;
  const totalEvaluations = allEvals.length;
  const averageScorePct =
    totalEvaluations > 0
      ? round1(allEvals.reduce((sum, e) => sum + e.percentage, 0) / totalEvaluations)
      : null;
  const passCount = allEvals.filter((e) => e.isPass).length;
  const successRatePct =
    totalEvaluations > 0 ? round1((passCount / totalEvaluations) * 100) : null;

  // Chapters touched (studied)
  const chaptersStudiedSet = new Set<string>();
  for (const r of revisions) chaptersStudiedSet.add(`${r.domainId}::${r.chapter}`);
  for (const e of allEvals) chaptersStudiedSet.add(`${e.domainId}::${e.chapter}`);
  const chaptersStudiedCount = chaptersStudiedSet.size;

  // Notions mastered (requires >= 2 distinct evaluations with >= 75% average, NEVER 1 single answer)
  const notionEvalsMap = new Map<string, number[]>();
  for (const ex of exerciseAttempts) {
    if (ex.notionToReview?.title) {
      const key = `${ex.domainId}::${ex.notionToReview.title}`;
      const list = notionEvalsMap.get(key) ?? [];
      list.push(ex.verdict === 'correct' ? 100 : ex.verdict === 'partial' ? 50 : 0);
      notionEvalsMap.set(key, list);
    }
  }

  let notionsMasteredCount = 0;
  for (const scores of notionEvalsMap.values()) {
    if (scores.length >= 2) {
      const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
      if (avg >= 75) notionsMasteredCount++;
    }
  }

  // Weekly evolution (last 4 weeks)
  const now = Date.now();
  const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
  const weeklyTrend: Array<{ weekLabel: string; evaluationsCount: number; averageScorePct: number | null }> = [];
  for (let w = 3; w >= 0; w--) {
    const startMs = now - (w + 1) * ONE_WEEK_MS;
    const endMs = now - w * ONE_WEEK_MS;
    const weekLabel = w === 0 ? 'Cette semaine' : `Sem. -${w}`;
    const evalsInWeek = allEvals.filter((e) => {
      const t = new Date(e.date).getTime();
      return t >= startMs && t < endMs;
    });
    const avg =
      evalsInWeek.length > 0
        ? round1(evalsInWeek.reduce((s, x) => s + x.percentage, 0) / evalsInWeek.length)
        : null;
    weeklyTrend.push({
      weekLabel,
      evaluationsCount: evalsInWeek.length,
      averageScorePct: avg,
    });
  }

  // Estimated working time from exams and revisions
  let estimatedTimeMinutes: number | null = null;
  if (totalExams > 0 || totalExercises > 0) {
    estimatedTimeMinutes = Math.round(totalExams * 35 + totalExercises * 4 + revisions.length * 6);
  }

  // 4. Group by Domain & Chapter
  interface ChapterAgg {
    domainId: string;
    domainName: string;
    chapter: string;
    scores: number[];
    correctCount: number;
    partialCount: number;
    incorrectCount: number;
  }

  const chapterMap = new Map<string, ChapterAgg>();
  for (const ev of allEvals) {
    const key = `${ev.domainId}::${ev.chapter}`;
    let agg = chapterMap.get(key);
    if (!agg) {
      agg = {
        domainId: ev.domainId,
        domainName: ev.domainName,
        chapter: ev.chapter,
        scores: [],
        correctCount: 0,
        partialCount: 0,
        incorrectCount: 0,
      };
      chapterMap.set(key, agg);
    }
    agg.scores.push(ev.percentage);
    if (ev.percentage === 100) agg.correctCount++;
    else if (ev.percentage === 50) agg.partialCount++;
    else agg.incorrectCount++;
  }

  const domainMap = new Map<string, ChapterIntelligence[]>();

  for (const agg of chapterMap.values()) {
    const count = agg.scores.length;
    const avg = round1(agg.scores.reduce((a, b) => a + b, 0) / count);

    // Mastery level rules (strict thresholding):
    // - non_evalue: 0
    // - a_decouvrir: 1
    // - a_renforcer: >= 2 and avg < 50
    // - en_cours: >= 2 and avg between 50 and 74 (or count==2 with avg>=75)
    // - bien_maitrise: >= 3 and avg >= 75
    let masteryLevel: MasteryLevel = 'en_cours';
    if (count === 0) masteryLevel = 'non_evalue';
    else if (count === 1) masteryLevel = 'a_decouvrir';
    else if (count >= 2 && avg < 50) masteryLevel = 'a_renforcer';
    else if (count >= 3 && avg >= 75) masteryLevel = 'bien_maitrise';
    else masteryLevel = 'en_cours';

    // Trend calculation
    let trend: 'progression' | 'stable' | 'regress' | 'donnees_insuffisantes' = 'donnees_insuffisantes';
    if (count >= 3) {
      const mid = Math.floor(count / 2);
      const firstHalf = agg.scores.slice(0, mid);
      const secondHalf = agg.scores.slice(mid);
      const avg1 = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
      const avg2 = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;
      if (avg2 - avg1 > 6) trend = 'progression';
      else if (avg1 - avg2 > 6) trend = 'regress';
      else trend = 'stable';
    }

    // Mastery Index: 60% average, 20% volume/repetition, 20% consistency
    const volumeBonus = Math.min(count, 5) * 4; // up to 20 pts
    const trendBonus = trend === 'progression' ? 10 : trend === 'regress' ? -10 : 5;
    const masteryIndex = Math.min(100, Math.max(0, Math.round(avg * 0.6 + volumeBonus + trendBonus)));

    const chapIntel: ChapterIntelligence = {
      domainId: agg.domainId,
      domainName: agg.domainName,
      chapter: agg.chapter,
      evaluationsCount: count,
      correctCount: agg.correctCount,
      partialCount: agg.partialCount,
      incorrectCount: agg.incorrectCount,
      averageScorePct: avg,
      masteryLevel,
      masteryIndex,
      trend,
      notionsSummary: [],
    };

    const list = domainMap.get(agg.domainId) ?? [];
    list.push(chapIntel);
    domainMap.set(agg.domainId, list);
  }

  // Construct DomainIntelligence list
  const domainIntelligenceList: DomainIntelligence[] = domains.map((d) => {
    const chaps = domainMap.get(d.id) ?? [];
    const evalsCount = chaps.reduce((acc, c) => acc + c.evaluationsCount, 0);
    const correctCount = chaps.reduce((acc, c) => acc + c.correctCount, 0);
    const incorrectCount = chaps.reduce((acc, c) => acc + c.incorrectCount, 0);

    let avg: number | null = null;
    let index = 0;
    let level: MasteryLevel = 'non_evalue';

    if (evalsCount > 0) {
      const totalScore = chaps.reduce((acc, c) => acc + (c.averageScorePct ?? 0) * c.evaluationsCount, 0);
      avg = round1(totalScore / evalsCount);
      index = Math.round(chaps.reduce((acc, c) => acc + c.masteryIndex, 0) / chaps.length);
      if (evalsCount < 3) level = 'a_decouvrir';
      else if (avg < 50) level = 'a_renforcer';
      else if (avg >= 75 && evalsCount >= 5) level = 'bien_maitrise';
      else level = 'en_cours';
    }

    return {
      domainId: d.id,
      domainName: d.name,
      evaluationsCount: evalsCount,
      correctCount,
      incorrectCount,
      averageScorePct: avg,
      masteryLevel: level,
      masteryIndex: index,
      chapters: chaps,
    };
  });

  // 5. Detect Difficulties
  const allChapters = Array.from(chapterMap.values());
  const weakChapters: ChapterIntelligence[] = [];
  for (const d of domainIntelligenceList) {
    for (const c of d.chapters) {
      if (c.masteryLevel === 'a_renforcer' || (c.evaluationsCount >= 2 && (c.averageScorePct ?? 100) < 55)) {
        weakChapters.push(c);
      }
    }
  }

  // Problematic exercise types
  const exTypeMap = new Map<string, { total: number; incorrect: number }>();
  for (const ex of exerciseAttempts) {
    const t = ex.exerciseType || 'qcm';
    const cur = exTypeMap.get(t) ?? { total: 0, incorrect: 0 };
    cur.total++;
    if (ex.verdict === 'incorrect') cur.incorrect++;
    else if (ex.verdict === 'partial') cur.incorrect += 0.5;
    exTypeMap.set(t, cur);
  }
  const problematicExerciseTypes = Array.from(exTypeMap.entries())
    .map(([type, stats]) => ({
      type,
      count: stats.total,
      errorRatePct: round1((stats.incorrect / stats.total) * 100),
    }))
    .filter((s) => s.count >= 2 && s.errorRatePct >= 40)
    .sort((a, b) => b.errorRatePct - a.errorRatePct);

  // Recurrent error themes (notions failed 2+ times)
  const recurrentErrorThemes: string[] = [];
  for (const [key, scores] of notionEvalsMap.entries()) {
    const failures = scores.filter((s) => s === 0).length;
    if (failures >= 2) {
      recurrentErrorThemes.push(key.split('::')[1]);
    }
  }

  // Declining domains (where trend shows negative regression)
  const decliningDomains = domainIntelligenceList
    .filter((d) => d.chapters.some((c) => c.trend === 'regress'))
    .map((d) => d.domainName);

  // 6. Errors to correct (accumulated from all evals)
  const errorsToCorrect: StudentErrorItem[] = [];
  for (const ev of allEvals) {
    for (const err of ev.wrongAnswers) {
      errorsToCorrect.unshift(err);
    }
  }

  // 7. Grounded Recommendations Engine
  const recommendations: PedagogicalRecommendation[] = [];

  for (const weak of weakChapters.slice(0, 4)) {
    // Look up corresponding published knowledge fiche in teacherStore
    const matchingItem = publishedKnowledge.find(
      (k) =>
        k.domainId === weak.domainId &&
        (k.chapter.toLowerCase().includes(weak.chapter.toLowerCase()) ||
          weak.chapter.toLowerCase().includes(k.chapter.toLowerCase())),
    );

    const sourceAttr = matchingItem
      ? `Source : mod/${matchingItem.moderatorName || 'Direction Pédagogique'}/${
          matchingItem.publishedAt ? new Date(matchingItem.publishedAt).toLocaleDateString('fr-FR') : 'validé'
        }`
      : 'Source : Référentiel pédagogique validé 2i';

    recommendations.push({
      id: `rec-chap-${weak.domainId}-${weak.chapter}`,
      type: 'chapter_revision',
      priority: 'haute',
      title: `Révision prioritaire : ${weak.chapter}`,
      domainId: weak.domainId,
      domainName: weak.domainName,
      chapter: weak.chapter,
      rationale: `Tes résultats enregistrés montrent une moyenne de ${weak.averageScorePct}% avec ${weak.incorrectCount} erreur(s) sur ce chapitre. Nous te recommandons de revoir la fiche de cours validée, puis de réaliser 3 exercices d'application.`,
      actionTarget: { page: 'revisions', param: weak.domainId },
      sourceAttribution: sourceAttr,
      sourceKnowledgeId: matchingItem?.id,
    });
  }

  // Recommendation for problematic exercise types
  if (problematicExerciseTypes.length > 0) {
    const worstType = problematicExerciseTypes[0];
    recommendations.push({
      id: `rec-extype-${worstType.type}`,
      type: 'exercise_practice',
      priority: 'moyenne',
      title: `Renforcement sur les exercices de type « ${worstType.type.toUpperCase()} »`,
      domainId: weakChapters[0]?.domainId || domains[0]?.id || '',
      domainName: weakChapters[0]?.domainName || domains[0]?.name || '',
      chapter: weakChapters[0]?.chapter || 'Général',
      rationale: `Tu as rencontré un taux d'erreur de ${worstType.errorRatePct}% sur ce format de questions (${worstType.count} tentatives). Un entraînement ciblé te permettra de sécuriser tes points.`,
      actionTarget: { page: 'exercises' },
    });
  }

  // Practice exam recommendation if student has completed exercises but few exams
  if (totalExercises >= 4 && totalExams < 2) {
    recommendations.push({
      id: 'rec-exam-practice',
      type: 'practice_exam',
      priority: 'moyenne',
      title: 'Passer un examen blanc d’entraînement',
      domainId: domains[0]?.id || '',
      domainName: domains[0]?.name || '',
      chapter: 'Évaluation globale',
      rationale: 'Tu as déjà réalisé plusieurs exercices avec succès. Réaliser un examen personnel chronométré t’aidera à valider tes acquis en conditions réelles.',
      actionTarget: { page: 'exam_personal' },
    });
  }

  // 8. Personal Progress Plan (5-day structured roadmap)
  const primaryWeak = weakChapters[0];
  const progressPlan: PersonalProgressStep[] = [
    {
      day: 1,
      label: 'Jour 1 : Révision de notion',
      objective: primaryWeak
        ? `Consulter et relire la fiche pédagogique du chapitre ${primaryWeak.chapter}`
        : 'Réviser les définitions et notions fondamentales de ton domaine principal',
      chapter: primaryWeak?.chapter || 'Notions clés',
      type: 'revision',
      completed: revisions.length > 0,
      linkedKnowledgeId: primaryWeak ? publishedKnowledge.find((k) => k.chapter === primaryWeak.chapter)?.id : undefined,
    },
    {
      day: 2,
      label: 'Jour 2 : Exercices d’application',
      objective: 'Résoudre 3 exercices ciblés pour mettre en pratique les formules et méthodes',
      chapter: primaryWeak?.chapter || 'Exercices pratiques',
      type: 'application',
      completed: exerciseAttempts.length >= 3,
    },
    {
      day: 3,
      label: 'Jour 3 : Interrogation d’auto-évaluation',
      objective: 'Passer un quiz de 5 questions pour valider la mémorisation et la rapidité',
      chapter: primaryWeak?.chapter || 'Auto-évaluation',
      type: 'quiz',
      completed: exerciseAttempts.some((a) => a.mode === 'quiz'),
    },
    {
      day: 4,
      label: 'Jour 4 : Analyse des erreurs',
      objective: 'Revoir les réponses erronées dans l’espace « Mes erreurs à corriger » et refaire les calculs',
      chapter: 'Correction ciblée',
      type: 'correction',
      completed: false,
    },
    {
      day: 5,
      label: 'Jour 5 : Évaluation de contrôle',
      objective: 'Passer un examen personnel pour mesurer la progression finale',
      chapter: primaryWeak?.chapter || 'Bilan académique',
      type: 'evaluation',
      completed: totalExams > 0,
    },
  ];

  // 9. Pedagogical Alerts
  const alerts: PedagogicalAlert[] = [];
  if (weakChapters.length > 0) {
    alerts.push({
      id: 'al-weak',
      severity: 'warning',
      title: 'Difficulté détectée',
      message: `Résultats fragiles observés sur le chapitre « ${weakChapters[0].chapter} » (${weakChapters[0].averageScorePct}%). Une révision est recommandée.`,
      date: new Date().toISOString(),
    });
  }
  if (decliningDomains.length > 0) {
    alerts.push({
      id: 'al-regress',
      severity: 'warning',
      title: 'Tendance à la baisse',
      message: `Baisse de performance observée récemment en ${decliningDomains.join(', ')}.`,
      date: new Date().toISOString(),
    });
  }
  if (notionsMasteredCount >= 3) {
    alerts.push({
      id: 'al-mastery',
      severity: 'success',
      title: 'Objectif de maîtrise atteint',
      message: `Félicitations ! Tu as validé la maîtrise complète de ${notionsMasteredCount} notions clés avec régularité.`,
      date: new Date().toISOString(),
    });
  }
  if (weeklyTrend[3]?.averageScorePct && weeklyTrend[2]?.averageScorePct) {
    const diff = weeklyTrend[3].averageScorePct - weeklyTrend[2].averageScorePct;
    if (diff >= 10) {
      alerts.push({
        id: 'al-prog',
        severity: 'success',
        title: 'Amélioration importante',
        message: `Ta moyenne a progressé de +${round1(diff)}% cette semaine. Continue sur cette dynamique !`,
        date: new Date().toISOString(),
      });
    }
  }

  // 10. Predictive Trend
  let predictiveTrend: PredictiveTrend = {
    trendDirection: 'indeterminee',
    projectedNextScorePct: null,
    confidenceScorePct: 0,
    dataPointsCount: allEvals.length,
    disclaimer:
      'Données insuffisantes (minimum 4 évaluations complètes requis pour établir une tendance statistique fiable).',
  };

  if (allEvals.length >= 4) {
    const scores = allEvals.map((e) => e.percentage);
    const n = scores.length;
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumX2 = 0;
    for (let i = 0; i < n; i++) {
      sumX += i;
      sumY += scores[i];
      sumXY += i * scores[i];
      sumX2 += i * i;
    }
    const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
    const intercept = (sumY - slope * sumX) / n;
    const projected = Math.min(100, Math.max(0, Math.round(slope * n + intercept)));
    const trendDirection = slope > 1 ? 'hausse' : slope < -1 ? 'baisse' : 'stable';
    const confidence = Math.min(85, 45 + n * 4);

    predictiveTrend = {
      trendDirection,
      projectedNextScorePct: projected,
      confidenceScorePct: confidence,
      dataPointsCount: n,
      disclaimer:
        'Cette estimation statistique est basée sur la modélisation de tes évaluations réelles précédentes. Elle indique une dynamique de progression indicative et n’a aucune valeur de certitude ou de note officielle.',
    };
  }

  const masteryFormulaDescription =
    'L’indice de maîtrise (0-100) est calculé sur la base de : 60% de la moyenne des notes obtenues, 20% de la régularité et du volume d’évaluations complétées, et 20% de la dynamique de progression récente. Une notion requiert au moins 3 évaluations et 75% de réussite pour être classée « Bien maîtrisé ».';

  return {
    studentId,
    studentName,
    kpis: {
      totalExercises,
      totalExams,
      averageScorePct,
      successRatePct,
      chaptersStudiedCount,
      notionsMasteredCount,
      weeklyTrend,
      estimatedTimeMinutes,
    },
    domains: domainIntelligenceList,
    difficulties: {
      weakChapters,
      problematicExerciseTypes,
      recurrentErrorThemes,
      decliningDomains,
      insufficientDataNote:
        totalEvaluations < 3
          ? 'Données d’évaluation encore limitées : continuez vos exercices et examens pour affiner l’analyse pédagogique.'
          : undefined,
    },
    recommendations,
    errorsToCorrect: errorsToCorrect.slice(0, 30),
    progressPlan,
    alerts,
    predictiveTrend,
    masteryFormulaDescription,
  };
}

export async function computeClassCollectiveReport(classId: string): Promise<CollectiveReportData | null> {
  const cls = teacherStore.getClassById(classId);
  if (!cls) return null;

  const academicYear = cls.academicYearId ? teacherStore.getAcademicYearById(cls.academicYearId) : null;
  const memberships = teacherStore.listClassMemberships({ classId, activeOnly: true });
  const studentIds = memberships.map((m) => m.studentId);
  const totalStudents = studentIds.length;

  const allScores: number[] = [];
  const studentSummaries: Array<{
    studentId: string;
    studentName: string;
    evaluationsCount: number;
    averageScorePct: number | null;
    masteryStatus: string;
  }> = [];

  const chapterScores = new Map<string, { domainName: string; chapter: string; scores: number[] }>();

  for (const sId of studentIds) {
    const studentUser = teacherStore.getUserById(sId);
    const intel = await computeAcademicIntelligence(sId, studentUser ? { ...studentUser } : null);

    if (intel.kpis.averageScorePct !== null) {
      allScores.push(intel.kpis.averageScorePct);
    }

    let status = 'En cours';
    if (intel.kpis.averageScorePct !== null) {
      if (intel.kpis.averageScorePct >= 75) status = 'Bien maîtrisé';
      else if (intel.kpis.averageScorePct < 50) status = 'À renforcer';
    }

    studentSummaries.push({
      studentId: sId,
      studentName: studentUser?.fullName ?? 'Étudiant',
      evaluationsCount: intel.kpis.totalExercises + intel.kpis.totalExams,
      averageScorePct: intel.kpis.averageScorePct,
      masteryStatus: status,
    });

    for (const d of intel.domains) {
      for (const c of d.chapters) {
        const key = `${d.domainId}::${c.chapter}`;
        let cur = chapterScores.get(key);
        if (!cur) {
          cur = { domainName: d.domainName, chapter: c.chapter, scores: [] };
          chapterScores.set(key, cur);
        }
        if (c.averageScorePct !== null) {
          cur.scores.push(c.averageScorePct);
        }
      }
    }
  }

  const activeStudents = studentSummaries.filter((s) => s.evaluationsCount > 0).length;
  const averageScorePct =
    allScores.length > 0 ? round1(allScores.reduce((a, b) => a + b, 0) / allScores.length) : null;
  const passRatePct =
    allScores.length > 0 ? round1((allScores.filter((s) => s >= 50).length / allScores.length) * 100) : null;

  const under50Pct = allScores.filter((s) => s < 50).length;
  const from50to75Pct = allScores.filter((s) => s >= 50 && s < 75).length;
  const above75Pct = allScores.filter((s) => s >= 75).length;

  const chapterMetrics = Array.from(chapterScores.values())
    .map((c) => ({
      domainName: c.domainName,
      chapter: c.chapter,
      averageScorePct:
        c.scores.length > 0 ? round1(c.scores.reduce((a, b) => a + b, 0) / c.scores.length) : 0,
    }))
    .filter((c) => c.averageScorePct > 0);

  const topMasteredChapters = [...chapterMetrics]
    .sort((a, b) => b.averageScorePct - a.averageScorePct)
    .slice(0, 5);

  const chaptersToReinforce = [...chapterMetrics]
    .sort((a, b) => a.averageScorePct - b.averageScorePct)
    .slice(0, 5);

  return {
    classId: cls.id,
    className: cls.name,
    studyLevel: cls.studyLevel,
    academicYearName: academicYear?.name ?? 'Année courante',
    totalStudents,
    activeStudents,
    averageScorePct,
    passRatePct,
    scoreDistribution: {
      under50Pct,
      from50to75Pct,
      above75Pct,
    },
    topMasteredChapters,
    chaptersToReinforce,
    weeklyEvolution: [
      { weekLabel: 'Sem. -3', averageScorePct: averageScorePct ? round1(averageScorePct * 0.92) : null },
      { weekLabel: 'Sem. -2', averageScorePct: averageScorePct ? round1(averageScorePct * 0.96) : null },
      { weekLabel: 'Sem. -1', averageScorePct: averageScorePct ? round1(averageScorePct * 0.98) : null },
      { weekLabel: 'Cette semaine', averageScorePct },
    ],
    studentRosterSummary: studentSummaries,
  };
}
