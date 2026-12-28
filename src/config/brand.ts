export const BRAND = {
  name: '2i AI Student',
  tagline: "Pose-moi tes questions sur la Banque, la Finance et l'Assurance. Apprenons ensemble.",
  greetingLine1: 'SALUT FILS,',
  greetingLine2: 'ON FAIT QUOI ?',
  domains: ['Banque', 'Finance', 'Assurance'] as const,
} as const;

export interface StarterPrompt {
  id: string;
  domain: 'Banque' | 'Finance' | 'Assurance';
  label: string;
  prompt: string;
}

export const STARTER_PROMPTS: StarterPrompt[] = [
  {
    id: 'bank-amort',
    domain: 'Banque',
    label: 'Tableau d’amortissement',
    prompt:
      "Explique-moi le calcul d'une mensualité constante pour un prêt bancaire avec la formule mathématique et un tableau d'amortissement sur 4 périodes.",
  },
  {
    id: 'fin-van',
    domain: 'Finance',
    label: 'VAN et TRI',
    prompt:
      'Quelle est la différence entre la VAN et le TRI ? Présente les formules, les critères de décision et un exemple chiffré comparatif.',
  },
  {
    id: 'ins-prime',
    domain: 'Assurance',
    label: 'Prime pure & commerciale',
    prompt:
      'Comment passe-t-on de la prime pure à la prime commerciale et à la prime totale en assurance ? Donne la formule et un tableau récapitulatif.',
  },
];

export interface ModuleRoadmapInfo {
  id: 'courses' | 'revisions' | 'exercises' | 'assessments';
  title: string;
  subtitle: string;
  description: string;
  plannedFeatures: string[];
  starterPrompt: string;
  starterButtonLabel: string;
}

export const ROADMAP_MODULES: Record<ModuleRoadmapInfo['id'], ModuleRoadmapInfo> = {
  courses: {
    id: 'courses',
    title: 'Bibliothèque de cours',
    subtitle: 'Espace en préparation',
    description:
      'Cet espace accueillera prochainement les cours structurés, fiches synthétiques et supports validés en Banque, Finance et Assurance. Il sera relié à la future base de connaissances contrôlée.',
    plannedFeatures: [
      'Parcours classés par matière et niveau académique',
      'Fiches de synthèse avec formules et exemples corrigés',
      'Indexation documentaire connectée au moteur pédagogique',
    ],
    starterPrompt:
      'Fais-moi un plan structuré pour réviser les fondamentaux de la comptabilité bancaire.',
    starterButtonLabel: 'Demander un cours en conversation',
  },
  revisions: {
    id: 'revisions',
    title: 'Mes révisions',
    subtitle: 'Espace en préparation',
    description:
      'La section Mes révisions rassemblera tes fiches enregistrées, points essentiels extraits de tes échanges et rappels ciblés une fois le stockage serveur activé.',
    plannedFeatures: [
      'Sauvegarde des définitions, formules et tableaux clés',
      'Organisation par thème : Banque, Finance et Assurance',
      'Sessions de révision rapide avant examen',
    ],
    starterPrompt:
      'Aide-moi à construire une fiche de révision synthétique sur le ratio CET1 et les accords de Bâle III.',
    starterButtonLabel: 'Créer une fiche via le chat',
  },
  exercises: {
    id: 'exercises',
    title: 'Exercices',
    subtitle: 'Espace en préparation',
    description:
      'Les séries d’exercices guidés avec correction pas à pas et suivi de progression seront déployées dans une prochaine étape.',
    plannedFeatures: [
      'Cas pratiques en mathématiques financières et crédit',
      'Applications chiffrées en analyse financière et marchés',
      'Études de tarification et sinistres en assurance',
    ],
    starterPrompt:
      "Propose-moi un exercice corrigé étape par étape sur le calcul des intérêts composés et de la valeur acquise.",
    starterButtonLabel: 'Faire un exercice avec l’IA',
  },
  assessments: {
    id: 'assessments',
    title: 'Évaluations',
    subtitle: 'Espace en préparation',
    description:
      'Ce module proposera ultérieurement des quiz chronométrés et des évaluations par compétence. Aucun score ni test automatisé n’est encore actif dans cette version.',
    plannedFeatures: [
      'QCM ciblés sur la Banque, la Finance et l’Assurance',
      'Corrections argumentées avec renvoi vers les notions clés',
      'Historique des résultats une fois le stockage connecté',
    ],
    starterPrompt:
      "Pose-moi 3 questions d'auto-évaluation sur la mutualisation et l'aléa moral en assurance, puis attends mes réponses avant de corriger.",
    starterButtonLabel: 'Lancer une auto-évaluation orale/écrite',
  },
};
