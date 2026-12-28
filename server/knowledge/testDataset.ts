import type { KnowledgeItem } from './types.ts';

/**
 * DONNÉES DE TEST FICTIVES — ÉTAPE 2 (CERVEAU PÉDAGOGIQUE)
 *
 * Toutes les entrées ci-dessous sont explicitement marquées `isTestData: true`.
 * Elles servent uniquement à valider :
 *  - la recherche exacte, par synonymes et par relations multi-notions,
 *  - la distinction Cas 1 (disponible) / Cas 2 (partiel) / Cas 3 (absent) / hors domaine,
 *  - le blocage des statuts brouillon, en_attente et archive,
 *  - la traçabilité exacte des références.
 *
 * Elles ne doivent JAMAIS être présentées comme des cours officiels validés.
 */
export const FICTIVE_TEST_KNOWLEDGE: KnowledgeItem[] = [
  {
    id: 'knw-bnk-001',
    code: 'KNW-BNK-001',
    type: 'formule',
    title: "Mensualité constante d'un crédit amortissable",
    domainId: 'banque',
    subdomainId: 'bnk-credits',
    chapter: 'Chapitre 1 : Amortissement des emprunts indivis',
    definition:
      "La mensualité constante est le montant identique versé à chaque période mensuelle pour rembourser un prêt bancaire. Elle comprend une part d'intérêts (décroissante) et une part d'amortissement du capital (croissante).",
    detailedExplanation:
      "Dans un crédit à échéances constantes, les intérêts d'une période sont toujours calculés sur le capital restant dû au début de cette période. Comme le capital diminue après chaque versement, la charge d'intérêts baisse progressivement et la part de capital remboursé augmente d'autant afin de maintenir un versement total identique.",
    formulas: [
      {
        label: 'Mensualité constante (taux mensuel proportionnel)',
        latex: 'M = C_0 \\times \\frac{i}{1 - (1 + i)^{-n}}',
        notes: 'Utilisée lorsque les remboursements sont mensuels et à taux fixe.',
      },
      {
        label: 'Taux périodique mensuel',
        latex: 'i = \\frac{t_{\\text{annuel}}}{12}',
      },
    ],
    variables: [
      { symbol: 'M', meaning: 'Montant de la mensualité constante (hors assurance)', unit: 'devise / mois' },
      { symbol: 'C_0', meaning: 'Capital initial emprunté', unit: 'devise' },
      { symbol: 'i', meaning: 'Taux d’intérêt périodique mensuel', unit: 'décimal' },
      { symbol: 'n', meaning: 'Nombre total de mensualités', unit: 'mois' },
    ],
    practicalExamples: [
      {
        title: 'Emprunt fictif court de 10 000 € sur 4 mois à 12 % annuel',
        scenario: 'Capital C0 = 10 000 €, taux annuel = 12 % (soit i = 1 % par mois), n = 4 périodes.',
        solution:
          'M = 10 000 × 0,01 / (1 − 1,01⁻⁴) ≈ 2 562,81 € par mois. M1 : intérêts 100,00 €, amortissement 2 462,81 €, CRD 7 537,19 €. M2 : intérêts 75,37 €, amortissement 2 487,44 €, CRD 5 049,75 €. M3 : intérêts 50,50 €, amortissement 2 512,31 €, CRD 2 537,44 €. M4 : intérêts 25,37 €, amortissement 2 537,44 €, CRD 0,00 €.',
      },
    ],
    applications: [
      'Construction d’un tableau d’amortissement de crédit immobilier ou à la consommation.',
      'Vérification de la capacité de remboursement et du taux d’endettement d’un client.',
      'Comparaison du coût total des intérêts entre deux durées de prêt.',
    ],
    exercises: [
      {
        id: 'ex-bnk-001',
        statement:
          'Un emprunt fictif de 5 000 € est remboursé sur 2 périodes mensuelles au taux mensuel de 1 %. Calculer la mensualité constante.',
        solution: 'M = 5 000 × 0,01 / (1 − 1,01⁻²) ≈ 2 537,56 €.',
      },
    ],
    corrections: [
      'Étape 1 : vérifier i = 0,01 et n = 2. Étape 2 : calculer (1 + 0,01)⁻² ≈ 0,980296. Étape 3 : dénominateur ≈ 0,019704. Étape 4 : M ≈ 50 / 0,019704 ≈ 2 537,56 €.',
    ],
    sources: [
      {
        id: 'src-bnk-001',
        title: 'Jeu de test fictif — Techniques du crédit bancaire',
        reference: 'TEST-BNK-CH1-V1',
        kind: 'test_fictif',
      },
    ],
    author: 'Équipe Test 2i (fictif)',
    createdAt: '2026-12-20T09:00:00Z',
    updatedAt: '2026-12-27T08:00:00Z',
    status: 'valide',
    version: 1,
    synonyms: [
      'annuite constante',
      'echeance constante',
      'remboursement pret bancaire',
      'echeance de pret',
      'tableau amortissement',
      'credit amortissable',
      'mensualite credit',
      'remboursement emprunt',
    ],
    technicalTerms: ['capital restant du', 'amortissement constant', 'taux periodique', 'annuite'],
    relatedKnowledgeIds: ['knw-bnk-002', 'knw-bnk-003'],
    isTestData: true,
  },
  {
    id: 'knw-bnk-003',
    code: 'KNW-BNK-003',
    type: 'methode',
    title: "Tableau d'amortissement (emprunt bancaire)",
    domainId: 'banque',
    subdomainId: 'bnk-credits',
    chapter: 'Chapitre 1 : Amortissement des emprunts indivis',
    definition:
      "Le tableau d'amortissement est l'échéancier détaillé d'un prêt bancaire. Il présente, pour chaque période de remboursement, le capital restant dû en début de période, les intérêts, l'amortissement du capital, la mensualité (ou annuité) totale et le capital restant dû en fin de période.",
    detailedExplanation:
      "Chaque ligne du tableau respecte deux égalités fondamentales : (1) Échéance = Intérêts + Amortissement du capital ; (2) Capital restant dû fin de période = Capital restant dû début de période − Amortissement. À la dernière période, le capital restant dû doit être exactement égal à zéro.",
    formulas: [
      {
        label: 'Intérêts de la période k',
        latex: 'I_k = CRD_{k-1} \\times i',
      },
      {
        label: 'Amortissement du capital à la période k',
        latex: 'A_k = M_k - I_k',
      },
      {
        label: 'Capital restant dû en fin de période k',
        latex: 'CRD_k = CRD_{k-1} - A_k',
      },
    ],
    variables: [
      { symbol: 'CRD_{k-1}', meaning: 'Capital restant dû en début de période k', unit: 'devise' },
      { symbol: 'I_k', meaning: 'Intérêts dus pour la période k', unit: 'devise' },
      { symbol: 'A_k', meaning: 'Part de capital remboursé à la période k', unit: 'devise' },
      { symbol: 'M_k', meaning: 'Échéance totale (hors assurance) de la période k', unit: 'devise' },
      { symbol: 'i', meaning: 'Taux périodique du prêt', unit: 'décimal' },
    ],
    practicalExamples: [
      {
        title: "Exemple fictif sur 4 périodes (10 000 € à 1 % / période, échéance constante)",
        scenario: 'Capital initial C0 = 10 000 €, i = 1 % par période, M = 2 562,81 €.',
        solution:
          'P1 : CRD début 10 000,00 € | Intérêts 100,00 € | Amortissement 2 462,81 € | Échéance 2 562,81 € | CRD fin 7 537,19 €. P2 : CRD début 7 537,19 € | Intérêts 75,37 € | Amortissement 2 487,44 € | Échéance 2 562,81 € | CRD fin 5 049,75 €. P3 : CRD début 5 049,75 € | Intérêts 50,50 € | Amortissement 2 512,31 € | Échéance 2 562,81 € | CRD fin 2 537,44 €. P4 : CRD début 2 537,44 € | Intérêts 25,37 € | Amortissement 2 537,44 € | Échéance 2 562,81 € | CRD fin 0,00 €.',
      },
    ],
    applications: [
      "Présentation réglementaire de l'échéancier remis à l'emprunteur lors de la souscription d'un crédit.",
      'Calcul du coût total des intérêts et du capital restant dû en cas de remboursement anticipé.',
    ],
    exercises: [
      {
        id: 'ex-bnk-003',
        statement:
          "Sur la première ligne d'un prêt fictif de 8 000 € à 0,5 % par mois avec une mensualité de 1 000 €, calcule les intérêts I1, l'amortissement A1 et le CRD1.",
        solution: 'I1 = 8 000 × 0,005 = 40 €. A1 = 1 000 − 40 = 960 €. CRD1 = 8 000 − 960 = 7 040 €.',
      },
    ],
    corrections: [
      'Toujours calculer I_k sur le capital restant dû de début de période avant de déduire A_k.',
    ],
    sources: [
      {
        id: 'src-bnk-003',
        title: "Donnée de test fictive — Tableau d'amortissement bancaire",
        reference: 'TEST-BNK-AMORT-V1',
        kind: 'test_fictif',
      },
    ],
    author: 'Jeu de test 2i (fictif)',
    createdAt: '2026-12-27T08:40:00Z',
    updatedAt: '2026-12-27T08:40:00Z',
    status: 'valide',
    version: 1,
    synonyms: [
      'tableau amortissement',
      "tableau d amortissement",
      'echeancier pret',
      'echeancier credit',
      'plan remboursement',
      'amortissement emprunt',
    ],
    technicalTerms: ['capital restant du', 'echeance', 'interets', 'amortissement capital'],
    relatedKnowledgeIds: ['knw-bnk-001'],
    isTestData: true,
  },
  {
    id: 'knw-bnk-002',
    code: 'KNW-BNK-002',
    type: 'formule',
    title: "Intérêts simples et valeur acquise d'un placement court terme",
    domainId: 'banque',
    subdomainId: 'bnk-epargne',
    chapter: 'Chapitre 2 : Rémunération de l’épargne à court terme',
    definition:
      "Les intérêts simples sont calculés uniquement sur le capital initial placé, sans capitalisation des intérêts acquis en cours de placement. La valeur acquise correspond à la somme du capital initial et des intérêts produits.",
    detailedExplanation:
      "En pratique bancaire, la méthode des intérêts simples s'applique généralement aux opérations de moins d'un an (placements monétaires à court terme, découverts, escompte commercial). La durée est exprimée en fraction d'année selon la convention retenue (360 jours en année commerciale ou 365 jours en année civile).",
    formulas: [
      {
        label: 'Intérêts simples (durée en jours, base 360)',
        latex: 'I = \\frac{C_0 \\times t \\times n_j}{360}',
      },
      {
        label: 'Valeur acquise',
        latex: 'V_a = C_0 + I = C_0 \\left(1 + \\frac{t \\times n_j}{360}\\right)',
      },
    ],
    variables: [
      { symbol: 'I', meaning: 'Montant des intérêts produits', unit: 'devise' },
      { symbol: 'C_0', meaning: 'Capital initial placé', unit: 'devise' },
      { symbol: 't', meaning: 'Taux d’intérêt annuel nominal', unit: 'décimal' },
      { symbol: 'n_j', meaning: 'Durée du placement', unit: 'jours' },
    ],
    practicalExamples: [
      {
        title: 'Placement fictif de 12 000 € pendant 90 jours à 4 %',
        scenario: 'C0 = 12 000 €, t = 0,04, nj = 90 jours (base 360).',
        solution: 'I = (12 000 × 0,04 × 90) / 360 = 120 €. Valeur acquise Va = 12 120 €.',
      },
    ],
    applications: [
      'Calcul du rendement d’un dépôt à terme inférieur à un an.',
      'Estimation du coût d’une facilité de caisse ou d’un découvert ponctuel.',
    ],
    exercises: [
      {
        id: 'ex-bnk-002',
        statement: 'Un capital fictif de 18 000 € est placé 60 jours à 3 % l’an (base 360). Calculer I et Va.',
        solution: 'I = (18 000 × 0,03 × 60) / 360 = 90 €. Va = 18 090 €.',
      },
    ],
    corrections: ['Appliquer directement I = C0 × t × nj / 360 puis additionner au capital initial.'],
    sources: [
      {
        id: 'src-bnk-002',
        title: 'Jeu de test fictif — Épargne et rémunération',
        reference: 'TEST-BNK-CH2-V1',
        kind: 'test_fictif',
      },
    ],
    author: 'Équipe Test 2i (fictif)',
    createdAt: '2026-12-20T09:10:00Z',
    updatedAt: '2026-12-27T08:00:00Z',
    status: 'valide',
    version: 1,
    synonyms: [
      'interet simple',
      'placement court terme',
      'depot a terme',
      'valeur acquise',
      'interets non capitalises',
      'remuneration epargne',
    ],
    technicalTerms: ['base 360', 'annee commerciale', 'taux nominal'],
    relatedKnowledgeIds: ['knw-bnk-001', 'knw-fin-001'],
    isTestData: true,
  },
  {
    id: 'knw-fin-001',
    code: 'KNW-FIN-001',
    type: 'formule',
    title: 'Valeur Actuelle Nette (VAN)',
    domainId: 'finance',
    subdomainId: 'fin-analyse',
    chapter: 'Chapitre 1 : Critères de choix d’investissement',
    definition:
      "La Valeur Actuelle Nette (VAN) mesure la création de valeur monétaire générée par un projet d'investissement après récupération du capital initial et rémunération exigée au taux d'actualisation.",
    detailedExplanation:
      "La VAN actualise à la date t = 0 l'ensemble des flux nets de trésorerie (cash-flows) futurs ainsi que la valeur résiduelle éventuelle, puis soustrait l'investissement initial. Critère de décision : si VAN > 0, le projet crée de la valeur et est acceptable ; si VAN = 0, le projet rémunère exactement au taux exigé ; si VAN < 0, le projet détruit de la valeur et doit être rejeté.",
    formulas: [
      {
        label: 'Valeur Actuelle Nette',
        latex: 'VAN = \\sum_{t=1}^{n} \\frac{CF_t}{(1 + r)^t} - I_0',
        notes: 'Une valeur résiduelle VR en année n s’ajoute au flux de la dernière période.',
      },
    ],
    variables: [
      { symbol: 'VAN', meaning: 'Valeur Actuelle Nette du projet', unit: 'devise' },
      { symbol: 'CF_t', meaning: 'Flux net de trésorerie généré à la période t', unit: 'devise' },
      { symbol: 'r', meaning: 'Taux d’actualisation exigé (coût du capital)', unit: 'décimal' },
      { symbol: 'n', meaning: 'Durée de vie du projet', unit: 'années' },
      { symbol: 'I_0', meaning: 'Investissement initial décaissé en t = 0', unit: 'devise' },
    ],
    practicalExamples: [
      {
        title: 'Projet fictif d’investissement sur 3 ans',
        scenario: 'I0 = 100 000 €, r = 10 %, CF1 = 40 000 €, CF2 = 50 000 €, CF3 = 40 000 €.',
        solution:
          'VAN = 40 000/1,1 + 50 000/1,1² + 40 000/1,1³ − 100 000 ≈ 36 363,64 + 41 322,31 + 30 052,59 − 100 000 = +7 738,54 €. Comme VAN > 0, le projet crée de la valeur.',
      },
    ],
    applications: [
      'Arbitrage entre plusieurs projets d’investissement mutuellement exclusifs.',
      'Estimation de la contribution d’un actif à la valeur de l’entreprise.',
    ],
    exercises: [
      {
        id: 'ex-fin-001',
        statement: 'Un projet fictif coûte 50 000 € et rapporte 30 000 € en année 1 et 30 000 € en année 2 au taux de 8 %. Calculer la VAN.',
        solution: 'VAN = 30 000/1,08 + 30 000/1,08² − 50 000 ≈ 27 777,78 + 25 720,16 − 50 000 = +3 497,94 €.',
      },
    ],
    corrections: ['Actualiser séparément chaque flux à la date 0 puis soustraire I0.'],
    sources: [
      {
        id: 'src-fin-001',
        title: 'Jeu de test fictif — Choix d’investissement',
        reference: 'TEST-FIN-CH1-V1',
        kind: 'test_fictif',
      },
    ],
    author: 'Équipe Test 2i (fictif)',
    createdAt: '2026-12-21T10:00:00Z',
    updatedAt: '2026-12-27T08:00:00Z',
    status: 'valide',
    version: 1,
    synonyms: [
      'npv',
      'net present value',
      'valeur nette actuelle',
      'creation de valeur',
      'rentabilite projet',
      'actualisation flux',
      'choix investissement',
    ],
    technicalTerms: ['cash-flow', 'taux actualisation', 'investissement initial', 'van'],
    relatedKnowledgeIds: ['knw-fin-002'],
    isTestData: true,
  },
  {
    id: 'knw-fin-002',
    code: 'KNW-FIN-002',
    type: 'formule',
    title: 'Taux de Rentabilité Interne (TRI)',
    domainId: 'finance',
    subdomainId: 'fin-analyse',
    chapter: 'Chapitre 1 : Critères de choix d’investissement',
    definition:
      "Le Taux de Rentabilité Interne (TRI) est le taux d'actualisation qui annule exactement la Valeur Actuelle Nette (VAN = 0) d'un projet d'investissement.",
    detailedExplanation:
      "Le TRI s'exprime en pourcentage et représente le rendement intrinsèque annuel moyen du projet. Critère de décision : un projet est retenu si TRI > r (taux exigé) et rejeté si TRI < r. Contrairement à la VAN qui mesure un gain absolu en devise, le TRI mesure une performance relative. En cas de projets mutuellement exclusifs de tailles ou de durées différentes, les deux critères peuvent diverger : la VAN reste généralement privilégiée pour mesurer la création de richesse totale.",
    formulas: [
      {
        label: 'Équation définissant le TRI',
        latex: '\\sum_{t=1}^{n} \\frac{CF_t}{(1 + TRI)^t} - I_0 = 0',
        notes: 'Se résout généralement par interpolation linéaire ou méthode numérique.',
      },
    ],
    variables: [
      { symbol: 'TRI', meaning: 'Taux de Rentabilité Interne du projet', unit: '%' },
      { symbol: 'CF_t', meaning: 'Flux net de trésorerie à la période t', unit: 'devise' },
      { symbol: 'I_0', meaning: 'Investissement initial', unit: 'devise' },
      { symbol: 'n', meaning: 'Nombre de périodes', unit: 'années' },
    ],
    practicalExamples: [
      {
        title: 'Interprétation comparative VAN vs TRI (fictif)',
        scenario: 'Un projet A affiche une VAN de +7 738,54 € à r = 10 %. Si son TRI vaut environ 14,3 %, il dépasse le seuil exigé de 10 %.',
        solution:
          'VAN (+7 738,54 €) exprime le gain monétaire actualisé ; TRI (14,3 %) indique le rendement relatif annuel et la marge de sécurité par rapport au taux exigé de 10 %.',
      },
    ],
    applications: [
      'Évaluation rapide de la marge de sécurité d’un projet face à une hausse des taux.',
      'Comparaison complémentaire à la VAN lors d’un comité d’investissement.',
    ],
    exercises: [
      {
        id: 'ex-fin-002',
        statement: 'Un projet fictif de 100 € génère un unique flux de 115 € dans un an. Quel est son TRI ?',
        solution: '115 / (1 + TRI) − 100 = 0 donc 1 + TRI = 1,15 soit TRI = 15 %.',
      },
    ],
    corrections: ['Pour un flux unique à t = 1, le TRI s’obtient algébriquement sans interpolation.'],
    sources: [
      {
        id: 'src-fin-002',
        title: 'Jeu de test fictif — Choix d’investissement',
        reference: 'TEST-FIN-CH1-V1',
        kind: 'test_fictif',
      },
    ],
    author: 'Équipe Test 2i (fictif)',
    createdAt: '2026-12-21T10:15:00Z',
    updatedAt: '2026-12-27T08:00:00Z',
    status: 'valide',
    version: 1,
    synonyms: [
      'irr',
      'internal rate of return',
      'taux interne de rendement',
      'taux annulant la van',
      'rentabilite interne',
      'tri',
    ],
    technicalTerms: ['van nulle', 'interpolation lineaire', 'projets mutuellement exclusifs'],
    relatedKnowledgeIds: ['knw-fin-001'],
    isTestData: true,
  },
  {
    id: 'knw-fin-003',
    code: 'KNW-FIN-003',
    type: 'concept',
    title: 'Besoin en Fonds de Roulement (BFR)',
    domainId: 'finance',
    subdomainId: 'fin-gestion',
    chapter: 'Chapitre 2 : Équilibre financier fonctionnel',
    definition:
      "Le Besoin en Fonds de Roulement (BFR) représente le besoin de financement à court terme engendré par le décalage temporel entre les décaissements liés à l'exploitation (achats, salaires) et les encaissements clients.",
    detailedExplanation:
      "Lorsque le BFR est positif, l'entreprise doit financer ses stocks et créances clients avant de percevoir les paiements correspondants, ce qui exige un Fonds de Roulement Net Global (FRNG) suffisant ou un recours à la trésorerie passive. Lorsque le BFR est négatif (cas fréquent dans la grande distribution), l'activité génère une ressource de financement.",
    formulas: [
      {
        label: 'Formule synthétique du BFR',
        latex: 'BFR = \\text{Stocks} + \\text{Créances clients} - \\text{Dettes fournisseurs}',
        notes: 'Version simplifiée centrée sur le cycle d’exploitation courant.',
      },
    ],
    variables: [
      { symbol: 'BFR', meaning: 'Besoin en Fonds de Roulement', unit: 'devise' },
      { symbol: 'Stocks', meaning: 'Valeur comptable des stocks détenus', unit: 'devise' },
      { symbol: 'Créances clients', meaning: 'Factures émises non encore encaissées', unit: 'devise' },
      { symbol: 'Dettes fournisseurs', meaning: 'Factures reçues non encore payées', unit: 'devise' },
    ],
    practicalExamples: [
      {
        title: 'Calcul fictif d’un BFR d’exploitation',
        scenario: 'Stocks = 80 000 €, Créances clients = 120 000 €, Dettes fournisseurs = 90 000 €.',
        solution: 'BFR = 80 000 + 120 000 − 90 000 = 110 000 € à financer.',
      },
    ],
    applications: [
      'Diagnostic du besoin de trésorerie d’exploitation avant une demande de découvert.',
      'Suivi de la rotation des stocks et des délais de paiement clients/fournisseurs.',
    ],
    exercises: [
      {
        id: 'ex-fin-003',
        statement: 'Si les stocks valent 30 000 €, les créances 40 000 € et les dettes fournisseurs 85 000 €, quel est le BFR ?',
        solution: 'BFR = 30 000 + 40 000 − 85 000 = −15 000 € (ressource en fonds de roulement).',
      },
    ],
    corrections: ['Un résultat négatif signifie que les dettes d’exploitation excèdent les actifs circulants d’exploitation.'],
    sources: [
      {
        id: 'src-fin-003',
        title: 'Jeu de test fictif — Gestion financière et exploitation',
        reference: 'TEST-FIN-CH2-V1',
        kind: 'test_fictif',
      },
    ],
    author: 'Équipe Test 2i (fictif)',
    createdAt: '2026-12-22T11:00:00Z',
    updatedAt: '2026-12-27T08:00:00Z',
    status: 'valide',
    version: 1,
    synonyms: [
      'bfr',
      'besoin financement exploitation',
      'decalage tresorerie',
      'working capital requirement',
      'bfr exploitation',
    ],
    technicalTerms: ['stocks', 'creances clients', 'dettes fournisseurs', 'frng', 'cycle exploitation'],
    relatedKnowledgeIds: [],
    missingCoverageTopics: [
      'ratios normatifs sectoriels de BFR par industrie',
      'barèmes comparatifs de BFR en jours de chiffre d’affaires par secteur',
    ],
    isTestData: true,
  },
  {
    id: 'knw-fin-004',
    code: 'KNW-FIN-004',
    type: 'formule',
    title: "Capacité d'autofinancement (CAF)",
    domainId: 'finance',
    subdomainId: 'fin-analyse',
    chapter: 'Chapitre 3 : Soldes intermédiaires de gestion et flux internes',
    definition:
      "La capacité d'autofinancement (CAF) représente le surplus monétaire potentiel dégagé par l'activité courante de l'entreprise au cours d'un exercice, avant distribution de dividendes. Elle regroupe les produits encaissables moins les charges décaissables (hors cessions d'actifs).",
    detailedExplanation:
      "La CAF mesure l'aptitude de l'entreprise à financer elle-même ses investissements, le remboursement de ses dettes financières et la rémunération de ses actionnaires sans recourir à un financement externe. Elle se calcule selon deux méthodes équivalentes : la méthode additive (à partir du résultat net) et la méthode soustractive (à partir de l'EBE).",
    formulas: [
      {
        label: 'Méthode additive (à partir du Résultat Net)',
        latex: 'CAF = RN + DAP - RAP - PCEA + VCEAC',
        notes: 'On réintègre les charges calculées non décaissables et on retire les produits calculés non encaissables ainsi que les plus/moins-values de cession.',
      },
      {
        label: 'Méthode soustractive (à partir de l’EBE)',
        latex: 'CAF = EBE + \\text{Produits encaissables restants} - \\text{Charges décaissables restantes}',
      },
    ],
    variables: [
      { symbol: 'CAF', meaning: "Capacité d'autofinancement de l'exercice", unit: 'devise' },
      { symbol: 'RN', meaning: "Résultat net comptable de l'exercice", unit: 'devise' },
      { symbol: 'DAP', meaning: 'Dotations aux amortissements et provisions (charges non décaissées)', unit: 'devise' },
      { symbol: 'RAP', meaning: 'Reprises sur amortissements et provisions (produits non encaissés)', unit: 'devise' },
      { symbol: 'PCEA', meaning: "Produits de cessions d'éléments d'actif", unit: 'devise' },
      { symbol: 'VCEAC', meaning: "Valeur comptable des éléments d'actif cédés", unit: 'devise' },
      { symbol: 'EBE', meaning: "Excédent Brut d'Exploitation", unit: 'devise' },
    ],
    practicalExamples: [
      {
        title: 'Calcul fictif de la CAF par la méthode additive',
        scenario: 'RN = 120 000 €, DAP = 45 000 €, RAP = 10 000 €, PCEA = 15 000 €, VCEAC = 12 000 €.',
        solution:
          'CAF = 120 000 + 45 000 − 10 000 − 15 000 + 12 000 = 152 000 €. Si 32 000 € de dividendes sont versés, l’autofinancement net vaut 120 000 €.',
      },
    ],
    applications: [
      'Mesure de la capacité de remboursement bancaire via le ratio Dettes financières nettes / CAF.',
      'Élaboration du tableau de financement et du plan de trésorerie prévisionnel.',
    ],
    exercises: [
      {
        id: 'ex-fin-004',
        statement:
          'Une entreprise fictive affiche un résultat net de 80 000 €, des dotations de 25 000 € et des reprises de 5 000 € (sans cession). Calculer sa CAF.',
        solution: 'CAF = 80 000 + 25 000 − 5 000 = 100 000 €.',
      },
    ],
    corrections: [
      'La CAF étant un flux potentiel, elle ne tient pas compte du décalage des créances clients et dettes fournisseurs (BFR).',
    ],
    sources: [
      {
        id: 'src-fin-004',
        title: "Donnée de test fictive — Capacité d'autofinancement",
        reference: 'TEST-FIN-CAF-V1',
        kind: 'test_fictif',
      },
    ],
    author: 'Jeu de test 2i (fictif)',
    createdAt: '2026-12-27T08:40:00Z',
    updatedAt: '2026-12-27T08:40:00Z',
    status: 'valide',
    version: 1,
    synonyms: [
      'caf',
      'capacite autofinancement',
      "capacite d autofinancement",
      'autofinancement',
      'flux interne tresorerie',
      'capacite financement interne',
    ],
    technicalTerms: ['resultat net', 'dotations amortissements', 'reprises provisions', 'ebe'],
    relatedKnowledgeIds: ['knw-fin-003'],
    isTestData: true,
  },
  {
    id: 'knw-ass-001',
    code: 'KNW-ASS-001',
    type: 'formule',
    title: 'Prime pure et prime commerciale en assurance',
    domainId: 'assurance',
    subdomainId: 'ass-techniques',
    chapter: 'Chapitre 1 : Fondements de la tarification',
    definition:
      "En assurance, la prime pure représente le coût statistique moyen du risque couvert. La prime commerciale y ajoute les frais de gestion et d'acquisition de l'assureur, et la prime totale (ou cotisation payée par l'assuré) intègre les frais accessoires et taxes.",
    detailedExplanation:
      "Cette décomposition permet d'assurer l'équilibre technique de la mutualité : la prime pure sert à indemniser les sinistres futurs (fréquence × coût moyen), tandis que les chargements financent le fonctionnement commercial et administratif de la compagnie sans entamer les provisions techniques destinées aux assurés.",
    formulas: [
      {
        label: 'Prime pure',
        latex: 'P_{\\text{pure}} = f \\times C_m',
      },
      {
        label: 'Prime commerciale',
        latex: 'P_{\\text{com}} = P_{\\text{pure}} + \\text{Chargements (acquisition + gestion)}',
      },
      {
        label: 'Prime totale (cotisation TTC)',
        latex: 'P_{\\text{totale}} = P_{\\text{com}} + \\text{Accessoires} + \\text{Taxes}',
      },
    ],
    variables: [
      { symbol: 'f', meaning: 'Fréquence annuelle moyenne de sinistre', unit: 'sinistres / contrat' },
      { symbol: 'C_m', meaning: 'Coût moyen d’un sinistre', unit: 'devise' },
      { symbol: 'P_{\\text{pure}}', meaning: 'Prime technique nette couvrant uniquement le risque', unit: 'devise' },
      { symbol: 'P_{\\text{com}}', meaning: 'Prime commerciale avant accessoires et taxes', unit: 'devise' },
      { symbol: 'P_{\\text{totale}}', meaning: 'Montant final réglé par le souscripteur', unit: 'devise' },
    ],
    practicalExamples: [
      {
        title: 'Tarification fictive d’un contrat multirisque',
        scenario:
          'Fréquence f = 0,10, coût moyen Cm = 2 000 €, chargements = 60 €, accessoires = 10 €, taxes = 27 €.',
        solution:
          'Prime pure = 0,10 × 2 000 = 200 €. Prime commerciale = 200 + 60 = 260 €. Prime totale = 260 + 10 + 27 = 297 €.',
      },
    ],
    applications: [
      'Élaboration d’une grille tarifaire annuelle en assurance non-vie.',
      'Analyse du ratio combiné (sinistres + frais) rapporté aux primes acquises.',
    ],
    exercises: [
      {
        id: 'ex-ass-001',
        statement:
          'Si f = 0,05, Cm = 3 000 € et que les chargements représentent 25 % de la prime pure, calculer la prime commerciale.',
        solution: 'P_pure = 150 €. Chargements = 37,50 €. P_com = 187,50 €.',
      },
    ],
    corrections: ['Calculer d’abord f × Cm pour obtenir P_pure, puis appliquer le chargement de 25 %.'],
    sources: [
      {
        id: 'src-ass-001',
        title: 'Jeu de test fictif — Techniques tarifaires d’assurance',
        reference: 'TEST-ASS-CH1-V1',
        kind: 'test_fictif',
      },
    ],
    author: 'Équipe Test 2i (fictif)',
    createdAt: '2026-12-23T09:30:00Z',
    updatedAt: '2026-12-27T08:00:00Z',
    status: 'valide',
    version: 1,
    synonyms: [
      'prime pure',
      'prime commerciale',
      'prime totale',
      'cotisation assurance',
      'tarification assurance',
      'calcul prime',
      'chargements acquisition gestion',
    ],
    technicalTerms: ['frequence sinistre', 'cout moyen', 'frais accessoires', 'mutualisation'],
    relatedKnowledgeIds: ['knw-ass-002'],
    isTestData: true,
  },
  {
    id: 'knw-ass-002',
    code: 'KNW-ASS-002',
    type: 'concept',
    title: 'Principe indemnitaire et franchise en assurance automobile',
    domainId: 'assurance',
    subdomainId: 'ass-sinistres',
    chapter: 'Chapitre 2 : Indemnisation et règlement des sinistres',
    definition:
      "Selon le principe indemnitaire applicable aux assurances de dommages (dont l'assurance automobile), l'indemnité versée après sinistre ne peut dépasser le montant réel du préjudice subi afin que l'assurance ne soit jamais une source d'enrichissement.",
    detailedExplanation:
      "Lors de la gestion d'un sinistre automobile matériel, l'assureur applique éventuellement une franchise (part du dommage restant à la charge de l'assuré). En cas de franchise absolue, le montant est systématiquement déduit de l'indemnité calculée par l'expert.",
    formulas: [
      {
        label: 'Indemnité avec franchise absolue',
        latex: 'I_{\\text{versée}} = \\max\\left(0,\\; D - F\\right)',
      },
    ],
    variables: [
      { symbol: 'I_{\\text{versée}}', meaning: 'Indemnité nette versée par l’assureur', unit: 'devise' },
      { symbol: 'D', meaning: 'Dommage matériel évalué et garanti', unit: 'devise' },
      { symbol: 'F', meaning: 'Franchise contractuelle absolue', unit: 'devise' },
    ],
    practicalExamples: [
      {
        title: 'Sinistre matériel fictif avec franchise absolue',
        scenario: 'Dommage garanti évalué à 1 400 €, franchise absolue de 300 €.',
        solution: 'Indemnité versée = 1 400 − 300 = 1 100 €.',
      },
    ],
    applications: [
      'Liquidation d’un dossier de sinistre automobile matériel.',
      'Lutte contre la fraude et l’aléa moral par le maintien d’une franchise.',
    ],
    exercises: [
      {
        id: 'ex-ass-002',
        statement: 'Un dommage garanti vaut 250 € avec une franchise absolue de 300 €. Quelle est l’indemnité ?',
        solution: 'max(0, 250 − 300) = 0 €. Le dommage reste intégralement à la charge de l’assuré.',
      },
    ],
    corrections: ['Une indemnité ne peut jamais être négative.'],
    sources: [
      {
        id: 'src-ass-002',
        title: 'Jeu de test fictif — Sinistres automobile',
        reference: 'TEST-ASS-CH2-V1',
        kind: 'test_fictif',
      },
    ],
    author: 'Équipe Test 2i (fictif)',
    createdAt: '2026-12-23T11:00:00Z',
    updatedAt: '2026-12-27T08:00:00Z',
    status: 'valide',
    version: 1,
    synonyms: [
      'principe indemnitaire',
      'indemnisation auto',
      'dedommagement accident',
      'franchise absolue',
      'reglement sinistre automobile',
    ],
    technicalTerms: ['sinistre', 'expertise', 'prejudice reel', 'franchise'],
    relatedKnowledgeIds: ['knw-ass-001'],
    isTestData: true,
  },
  // --- NON-VALIDATED TEST ENTRIES (must NEVER feed official AI responses) ---
  {
    id: 'knw-bnk-draft-001',
    code: 'KNW-BNK-DRAFT-001',
    type: 'concept',
    title: 'Titrisation de créances bancaires (BROUILLON TEST)',
    domainId: 'banque',
    subdomainId: 'bnk-reglementation',
    chapter: 'Chapitre test : Opérations hors bilan',
    definition:
      'Entrée fictive volontairement laissée au statut brouillon pour tester le filtrage de validation.',
    detailedExplanation:
      'Cette fiche ne doit jamais être utilisée ni citée par l’assistant tant qu’elle n’est pas passée au statut Validé.',
    formulas: [],
    variables: [],
    practicalExamples: [],
    applications: [],
    exercises: [],
    corrections: [],
    sources: [
      {
        id: 'src-draft-001',
        title: 'Brouillon fictif interne',
        reference: 'TEST-DRAFT-001',
        kind: 'test_fictif',
      },
    ],
    author: 'Équipe Test 2i (fictif)',
    createdAt: '2026-12-26T08:00:00Z',
    updatedAt: '2026-12-26T08:00:00Z',
    status: 'brouillon',
    version: 1,
    synonyms: ['titrisation', 'securitization', 'creances bancaires'],
    technicalTerms: ['spv', 'tranche senior'],
    relatedKnowledgeIds: [],
    isTestData: true,
  },
  {
    id: 'knw-ass-pending-001',
    code: 'KNW-ASS-PENDING-001',
    type: 'concept',
    title: 'Rente viagère immédiate en assurance vie (EN ATTENTE TEST)',
    domainId: 'assurance',
    subdomainId: 'ass-vie',
    chapter: 'Chapitre test : Prestations en rentes',
    definition:
      'Entrée fictive volontairement placée en attente de validation pour vérifier le blocage avant validation.',
    detailedExplanation:
      'Tant que son statut est en_attente, cette connaissance ne doit pas alimenter les réponses de 2i AI Student.',
    formulas: [],
    variables: [],
    practicalExamples: [],
    applications: [],
    exercises: [],
    corrections: [],
    sources: [
      {
        id: 'src-pending-001',
        title: 'Fiche fictive en attente',
        reference: 'TEST-PENDING-001',
        kind: 'test_fictif',
      },
    ],
    author: 'Équipe Test 2i (fictif)',
    createdAt: '2026-12-26T09:00:00Z',
    updatedAt: '2026-12-26T09:00:00Z',
    status: 'en_attente',
    version: 1,
    synonyms: ['rente viagere', 'assurance vie rente'],
    technicalTerms: ['table de mortalite', 'arrérages'],
    relatedKnowledgeIds: [],
    isTestData: true,
  },
  {
    id: 'knw-fin-arch-001',
    code: 'KNW-FIN-ARCH-001',
    type: 'concept',
    title: 'Grille indicative archivée de ratios fictifs (ARCHIVÉ TEST)',
    domainId: 'finance',
    subdomainId: 'fin-gestion',
    chapter: 'Archive test',
    definition: 'Entrée fictive archivée utilisée uniquement pour vérifier l’exclusion des archives.',
    detailedExplanation: 'Ne doit jamais apparaître comme source d’une réponse officielle.',
    formulas: [],
    variables: [],
    practicalExamples: [],
    applications: [],
    exercises: [],
    corrections: [],
    sources: [
      {
        id: 'src-arch-001',
        title: 'Archive fictive',
        reference: 'TEST-ARCH-001',
        kind: 'test_fictif',
      },
    ],
    author: 'Équipe Test 2i (fictif)',
    createdAt: '2026-11-01T08:00:00Z',
    updatedAt: '2026-12-01T08:00:00Z',
    status: 'archive',
    version: 1,
    synonyms: ['ratios archives', 'grille indicative archivee'],
    technicalTerms: [],
    relatedKnowledgeIds: [],
    isTestData: true,
  },
];
