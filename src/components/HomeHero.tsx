import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { BRAND, STARTER_PROMPTS } from '../config/brand';
import { subscribeCatalogUpdated } from '../services/domainSync';
import { knowledgeClient } from '../services/knowledgeClient';
import { BrandLogo } from './BrandLogo';

interface HomeHeroProps {
  customLogoUrl: string | null;
  onSelectPrompt: (prompt: string) => void;
}

export function HomeHero({ customLogoUrl, onSelectPrompt }: HomeHeroProps) {
  const [activeDomainNames, setActiveDomainNames] = useState<string[]>([]);

  useEffect(() => {
    let mounted = true;
    const load = () => {
      knowledgeClient
        .fetchDomains()
        .then((domains) => {
          if (mounted) setActiveDomainNames(domains.map((d) => d.name));
        })
        .catch(() => {
          // Keep default tagline if offline
        });
    };
    load();
    const unsub = subscribeCatalogUpdated(load);
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const dynamicTagline =
    activeDomainNames.length > 0
      ? `Pose-moi tes questions sur : ${activeDomainNames.join(', ')}. Apprenons ensemble.`
      : BRAND.tagline;

  return (
    <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-5 py-8 sm:px-8 sm:py-12">
      {/* Subtle centered logo watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
      >
        <div className="opacity-[0.045] sm:opacity-[0.05]">
          <BrandLogo customLogoUrl={customLogoUrl} size={320} watermark />
        </div>
      </div>

      {/* Main welcome typography */}
      <div className="relative z-10 flex w-full max-w-3xl flex-col items-center text-center">
        <h1 className="animate-fade-rise text-[clamp(2.15rem,7vw,4.1rem)] font-bold leading-[1.08] tracking-[-0.025em] text-white [text-wrap:balance]">
          <span className="block">{BRAND.greetingLine1}</span>
          <span className="block text-[#FFD700]">{BRAND.greetingLine2}</span>
        </h1>

        <p className="animate-fade-rise-delay-1 mt-5 max-w-xl text-[15px] leading-relaxed text-[#9FB3D1] sm:mt-6 sm:text-[17px]">
          {dynamicTagline}
        </p>

        {/* Three discreet interactive starter prompts for Banque, Finance, Assurance */}
        <div className="animate-fade-rise-delay-2 mt-9 grid w-full grid-cols-1 gap-2.5 sm:mt-11 sm:grid-cols-3 sm:gap-3">
          {STARTER_PROMPTS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectPrompt(item.prompt)}
              className="group flex min-h-[76px] flex-col items-start justify-between rounded-2xl border border-white/[0.09] bg-[#0B2348]/75 p-4 text-left transition-all duration-150 hover:border-[#FFD700]/45 hover:bg-[#0B2348] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
            >
              <span className="text-[11px] font-medium tracking-wide text-[#FFD700]/90">
                {item.domain}
              </span>
              <span className="mt-2 flex w-full items-center justify-between gap-2 text-sm font-medium text-white">
                <span className="leading-snug">{item.label}</span>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-[#9FB3D1] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#FFD700]"
                  aria-hidden="true"
                />
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
