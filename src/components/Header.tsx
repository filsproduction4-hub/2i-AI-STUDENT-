import { Menu, SquarePen } from 'lucide-react';
import { BRAND } from '../config/brand';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  customLogoUrl: string | null;
  onOpenMenu: () => void;
  onNewConversation: () => void;
  onGoHome: () => void;
}

export function Header({
  customLogoUrl,
  onOpenMenu,
  onNewConversation,
  onGoHome,
}: HeaderProps) {
  return (
    <header className="safe-top shrink-0 z-30 border-b border-white/[0.08] bg-[#061735]/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-2 sm:h-16 sm:gap-4 sm:px-5">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Ouvrir le menu"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#C3D1E6] transition-colors duration-150 hover:bg-[#0B2348] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onGoHome}
          className="flex min-h-[44px] min-w-0 items-center gap-2 rounded-xl px-2 transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700] sm:gap-2.5"
          aria-label="Retour à l'accueil 2i AI Student"
        >
          <BrandLogo customLogoUrl={customLogoUrl} size={30} />
          <span className="truncate whitespace-nowrap text-[15px] font-semibold tracking-tight text-white sm:text-base">
            {BRAND.name}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <PWAInstallButton variant="header" />
          <button
            type="button"
            onClick={onNewConversation}
            aria-label="Nouvelle conversation"
            title="Nouvelle conversation"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#FFD700] transition-colors duration-150 hover:bg-[#0B2348] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
          >
            <SquarePen className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
