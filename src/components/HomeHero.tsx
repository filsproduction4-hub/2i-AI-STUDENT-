import { BrandLogo } from './BrandLogo';

interface HomeHeroProps {
  customLogoUrl: string | null;
  onSelectPrompt?: (prompt: string) => void;
}

export function HomeHero({ customLogoUrl }: HomeHeroProps) {
  return (
    <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-5 py-8 sm:px-8 sm:py-12">
      <div className="flex items-center justify-center">
        <BrandLogo
          customLogoUrl={customLogoUrl}
          size={168}
          className="ring-2 ring-[#FFD700]/25 shadow-2xl shadow-black/50 sm:scale-110"
        />
      </div>
    </div>
  );
}
