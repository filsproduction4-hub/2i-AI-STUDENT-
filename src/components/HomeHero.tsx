import { ArrowRight, LogIn } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';
import type { ChatQuotaStatus, TeacherUser } from '../types';

interface HomeHeroProps {
  customLogoUrl: string | null;
  currentUser: TeacherUser | null;
  quota: ChatQuotaStatus | null;
  onContinueWithoutAccount: () => void;
  onOpenAuthModal: () => void;
  onSelectPrompt?: (prompt: string) => void;
}

export function HomeHero({
  customLogoUrl,
  currentUser,
  quota,
  onContinueWithoutAccount,
  onOpenAuthModal,
}: HomeHeroProps) {
  return (
    <div className="relative flex flex-1 flex-col items-center justify-center gap-8 overflow-hidden px-5 py-8 sm:px-8 sm:py-12">
      <div className="flex items-center justify-center">
        <BrandLogo
          customLogoUrl={customLogoUrl}
          size={168}
          className="ring-2 ring-[#FFD700]/25 shadow-2xl shadow-black/50 sm:scale-110"
        />
      </div>

      {!currentUser && (
        <div className="flex w-full max-w-md flex-col items-center gap-3">
          <div className="flex w-full flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={onContinueWithoutAccount}
              className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-white/[0.18] bg-[#0B2348] px-4 text-sm font-semibold text-white transition-colors hover:border-[#FFD700]/50 hover:bg-[#102E5C]"
            >
              <span>Continuer sans compte</span>
              <ArrowRight className="h-4 w-4 text-[#FFD700]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#FFD700] px-4 text-sm font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D]"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Se connecter / Créer un compte</span>
            </button>
          </div>
          {quota && !quota.authenticated && (
            <p className="text-center text-xs text-[#9FB3D1]">
              {quota.remaining !== null && quota.limit !== null
                ? `${quota.remaining} / ${quota.limit} questions gratuites restantes aujourd’hui · Inscription facultative`
                : '20 questions gratuites par jour · Inscription facultative'}
            </p>
          )}
        </div>
      )}

      <PWAInstallButton variant="hero" />
    </div>
  );
}
