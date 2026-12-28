import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'settings';
}

export function PWAInstallButton({ variant = 'sidebar' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Never show when already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  // On desktop browsers where beforeinstallprompt hasn't fired and not iOS
  if (!isInstallable && !isIOS) {
    if (variant !== 'settings') {
      return null;
    }
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#061735] p-4 text-xs text-[#9FB3D1]">
        <div className="flex items-center gap-2 font-semibold text-white">
          <Smartphone className="h-4 w-4 text-[#FFD700]" aria-hidden="true" />
          <span>Application installable</span>
        </div>
        <p className="mt-1.5 leading-relaxed">
          Ouvre 2i AI Student dans Chrome, Edge ou Safari sur mobile puis choisis « Installer
          l’application » ou « Ajouter à l’écran d’accueil » dans le menu du navigateur.
        </p>
      </div>
    );
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handleClick}
          className="flex min-h-[40px] w-full items-center gap-3 rounded-xl border border-[#FFD700]/25 bg-[#061735]/80 px-3 text-left text-xs font-medium text-[#FFD700] transition-colors hover:bg-[#0B2348]"
        >
          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {isInstallable ? 'Installer l’application' : 'Installer sur iPhone'}
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#FFD700] px-4 py-2.5 text-sm font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {isInstallable ? 'Installer 2i AI Student' : 'Installer sur iPhone / iPad'}
          </span>
        </button>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-white/[0.12] bg-[#0B2348] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <h3 id="ios-install-title" className="text-base font-bold text-white">
                Installer sur iPhone / iPad
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Fermer"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9FB3D1] hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <ol className="space-y-2.5 text-xs leading-relaxed text-[#C3D1E6]">
              <li className="flex items-start gap-2">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FFD700]/15 text-[11px] font-bold text-[#FFD700]">
                  1
                </span>
                <span>
                  Appuie sur le bouton <strong className="text-white">Partager</strong>{' '}
                  <Share className="inline h-3.5 w-3.5 text-[#FFD700]" aria-hidden="true" /> dans
                  la barre de Safari.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FFD700]/15 text-[11px] font-bold text-[#FFD700]">
                  2
                </span>
                <span>
                  Fais défiler puis sélectionne{' '}
                  <strong className="text-white">Sur l’écran d’accueil</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FFD700]/15 text-[11px] font-bold text-[#FFD700]">
                  3
                </span>
                <span>
                  Confirme en appuyant sur <strong className="text-white">Ajouter</strong>.
                </span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 min-h-[44px] w-full rounded-xl bg-[#FFD700] text-xs font-semibold text-[#061735] hover:bg-[#FFE44D]"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
}
