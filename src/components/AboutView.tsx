import { ArrowLeft } from 'lucide-react';
import { BRAND } from '../config/brand';
import { BrandLogo } from './BrandLogo';

interface AboutViewProps {
  customLogoUrl: string | null;
  onBackToChat: () => void;
}

export function AboutView({ customLogoUrl, onBackToChat }: AboutViewProps) {
  return (
    <div className="scrollbar-navy flex-1 overflow-y-auto px-4 py-7 sm:px-8 sm:py-12">
      <div className="animate-fade-rise mx-auto max-w-2xl">
        <button
          type="button"
          onClick={onBackToChat}
          className="mb-6 inline-flex min-h-[40px] items-center gap-2 rounded-lg px-2 text-sm text-[#9FB3D1] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Retour à la conversation</span>
        </button>

        <div className="flex items-center gap-4">
          <BrandLogo customLogoUrl={customLogoUrl} size={48} />
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {BRAND.name}
            </h1>
            <p className="text-sm text-[#FFD700]">Banque · Finance · Assurance</p>
          </div>
        </div>

        <p className="mt-6 text-[15px] leading-relaxed text-[#C3D1E6] sm:text-base">
          2i AI Student est un assistant pédagogique personnel conçu pour accompagner
          l’apprentissage structuré de la banque, de la finance et de l’assurance — sur
          smartphone Android comme sur ordinateur.
        </p>

        <div className="mt-8 space-y-6 border-t border-white/[0.09] pt-7">
          <section>
            <h2 className="text-base font-semibold text-white">Périmètre actuel</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#9FB3D1]">
              Dans cette première version, le moteur conversationnel est strictement orienté
              vers les notions, formules, tableaux et études de cas en Banque, Finance et
              Assurance. Les questions hors domaine sont poliment recentrées afin de garder un
              cadre d’étude rigoureux.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-white">Architecture sécurisée</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#9FB3D1]">
              L’interface frontend communique exclusivement avec un backend sécurisé via une
              couche d’abstraction dédiée. Aucune clé d’API n’est exposée dans le navigateur,
              et la structure du projet est préparée pour un futur déploiement sur Cloudflare
              Pages et Cloudflare Workers.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-white">Prochaines étapes prévues</h2>
            <ul className="mt-2 space-y-2 text-sm leading-relaxed text-[#9FB3D1]">
              <li className="flex items-baseline gap-3">
                <span className="font-mono text-xs text-[#FFD700]">01.</span>
                <span>Connexion à une base de connaissances contrôlée (système RAG).</span>
              </li>
              <li className="flex items-baseline gap-3">
                <span className="font-mono text-xs text-[#FFD700]">02.</span>
                <span>Synchronisation persistante de l’historique et des fiches de révision.</span>
              </li>
              <li className="flex items-baseline gap-3">
                <span className="font-mono text-xs text-[#FFD700]">03.</span>
                <span>Activation progressive des modules Cours, Révisions, Exercices et Évaluations.</span>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
