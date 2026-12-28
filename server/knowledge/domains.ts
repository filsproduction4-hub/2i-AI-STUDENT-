import type { DomainNode } from './types.ts';

/**
 * Initial hierarchical domain taxonomy for 2i AI Student.
 * Extensible: new domains or subdomains can be added here (or in D1)
 * without altering the search, generation, or UI architecture.
 */
export const INITIAL_DOMAINS: DomainNode[] = [
  {
    id: 'banque',
    code: 'BNK',
    name: 'Banque',
    description:
      'Opérations bancaires, financement par le crédit, épargne, moyens de paiement, relation client et cadre réglementaire.',
    order: 1,
    subdomains: [
      {
        id: 'bnk-operations',
        domainId: 'banque',
        name: 'Opérations bancaires',
        description: 'Fonctionnement des comptes, dépôts, services de base et opérations courantes.',
        order: 1,
      },
      {
        id: 'bnk-credits',
        domainId: 'banque',
        name: 'Crédits bancaires',
        description: 'Octroi, amortissement, garanties, taux et analyse du risque de crédit.',
        order: 2,
      },
      {
        id: 'bnk-epargne',
        domainId: 'banque',
        name: 'Épargne',
        description: 'Placements bancaires, rémunération de l’épargne, intérêts simples et composés.',
        order: 3,
      },
      {
        id: 'bnk-paiements',
        domainId: 'banque',
        name: 'Moyens de paiement',
        description: 'Virements, cartes, chèques, prélèvements et sécurité des transactions.',
        order: 4,
      },
      {
        id: 'bnk-relations',
        domainId: 'banque',
        name: 'Relations bancaires',
        description: 'Conseil, devoir de mise en garde, fidélisation et suivi clientèle.',
        order: 5,
      },
      {
        id: 'bnk-reglementation',
        domainId: 'banque',
        name: 'Réglementation bancaire',
        description: 'Conformité, LCB-FT, KYC, solvabilité et normes prudentielles (Bâle III).',
        order: 6,
      },
    ],
  },
  {
    id: 'finance',
    code: 'FIN',
    name: 'Finance',
    description:
      'Analyse et gestion financière, marchés financiers, mathématiques financières, finance d’entreprise et trésorerie.',
    order: 2,
    subdomains: [
      {
        id: 'fin-analyse',
        domainId: 'finance',
        name: 'Analyse financière',
        description: 'Lecture du bilan, diagnostic financier, ratios de rentabilité et création de valeur.',
        order: 1,
      },
      {
        id: 'fin-gestion',
        domainId: 'finance',
        name: 'Gestion financière',
        description: 'Choix d’investissement, équilibre financier, BFR et financement à long terme.',
        order: 2,
      },
      {
        id: 'fin-marches',
        domainId: 'finance',
        name: 'Marchés financiers',
        description: 'Actions, obligations, taux d’intérêt, produits dérivés et valorisation.',
        order: 3,
      },
      {
        id: 'fin-maths',
        domainId: 'finance',
        name: 'Mathématiques financières',
        description: 'Actualisation, capitalisation, annuités, emprunts indivis et taux équivalents.',
        order: 4,
      },
      {
        id: 'fin-entreprise',
        domainId: 'finance',
        name: "Finance d'entreprise",
        description: 'Structure financière, coût du capital, politique de dividende et évaluation.',
        order: 5,
      },
      {
        id: 'fin-tresorerie',
        domainId: 'finance',
        name: 'Gestion de trésorerie',
        description: 'Budget de trésorerie, liquidité à court terme, placements et couverture.',
        order: 6,
      },
    ],
  },
  {
    id: 'assurance',
    code: 'ASS',
    name: 'Assurance',
    description:
      'Assurance vie et non-vie, tarification, techniques d’assurance, mutualisation des risques et gestion des sinistres.',
    order: 3,
    subdomains: [
      {
        id: 'ass-vie',
        domainId: 'assurance',
        name: 'Assurance vie',
        description: 'Contrats d’épargne, prévoyance décès, capitalisation et rentes.',
        order: 1,
      },
      {
        id: 'ass-auto',
        domainId: 'assurance',
        name: 'Assurance automobile',
        description: 'Responsabilité civile obligatoire, garanties dommages et indemnisation.',
        order: 2,
      },
      {
        id: 'ass-incendie',
        domainId: 'assurance',
        name: 'Assurance incendie',
        description: 'Protection des biens, garanties annexes, vétusté et évaluation des dommages.',
        order: 3,
      },
      {
        id: 'ass-risques-divers',
        domainId: 'assurance',
        name: 'Risques divers',
        description: 'Multirisque, responsabilité civile générale, transport et assurances spécialisées.',
        order: 4,
      },
      {
        id: 'ass-techniques',
        domainId: 'assurance',
        name: "Techniques d'assurance",
        description: 'Mutualisation, prime pure, prime commerciale, provisions techniques et réassurance.',
        order: 5,
      },
      {
        id: 'ass-sinistres',
        domainId: 'assurance',
        name: 'Gestion des sinistres',
        description: 'Déclaration, expertise, principe indemnitaire, franchises et règlement.',
        order: 6,
      },
    ],
  },
];

export function getDomainName(domains: DomainNode[], domainId: string): string {
  return domains.find((d) => d.id === domainId)?.name ?? domainId;
}

export function getSubdomainName(domains: DomainNode[], subdomainId: string): string {
  for (const domain of domains) {
    const found = domain.subdomains.find((s) => s.id === subdomainId);
    if (found) return found.name;
  }
  return subdomainId;
}
