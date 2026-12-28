import { useState } from 'react';
import { Download, Monitor, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'banner' | 'header' | 'hero' | 'sidebar' | 'settings';
}

export function PWAInstallButton({ variant = 'sidebar' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [dismissedBanner, setDismissedBanner] = useState(false);

  // Never show when already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  if (variant === 'banner' && dismissedBanner) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else {
      setShowGuide(true);
    }
  };

  const buttonLabel = isInstallable
    ? 'Installer l’application'
    : isIOS
      ? 'Installer sur iPhone'
      : 'Installer l’application';

  return (
    <>
      {variant === 'banner' && (
        <div
          role="region"
          aria-label="Notification d’installation de l’application"
          className="safe-top shrink-0 z-40 border-b border-[#FFD700]/35 bg-[#0B2348] shadow-md shadow-black/30"
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:gap-3 sm:px-5 sm:py-2.5">
            <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FFD700]/15 text-[#FFD700]">
                <Download className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white sm:text-sm">
                  <span className="sm:hidden">2i AI Student</span>
                  <span className="hidden sm:inline">Installer 2i AI Student</span>
                </p>
                <p className="hidden truncate text-[11px] text-[#9FB3D1] sm:block">
                  Accède rapidement à l’application depuis ton écran d’accueil.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={handleClick}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#FFD700] px-2.5 text-[11px] font-bold text-[#061735] transition-colors hover:bg-[#FFE44D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:min-h-[36px] sm:px-3.5 sm:text-xs"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">Installer l’application</span>
              </button>
              <button
                type="button"
                onClick={() => setDismissedBanner(true)}
                aria-label="Masquer la notification d’installation"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9FB3D1] transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {variant === 'header' && (
        <button
          type="button"
          onClick={handleClick}
          aria-label="Installer l’application 2i AI Student"
          title="Installer l’application"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[#FFD700]/45 bg-[#0B2348] px-2.5 text-[11px] font-semibold text-[#FFD700] transition-colors duration-150 hover:bg-[#FFD700]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700] sm:h-10 sm:px-3 sm:text-xs"
        >
          <Download className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
          <span className="whitespace-nowrap">Installer</span>
        </button>
      )}

      {variant === 'hero' && (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#FFD700]/45 bg-[#0B2348]/90 px-5 py-2.5 text-sm font-semibold text-[#FFD700] shadow-lg shadow-black/25 transition-colors hover:border-[#FFD700] hover:bg-[#102E5C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
        >
          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{buttonLabel}</span>
        </button>
      )}

      {variant === 'sidebar' && (
        <button
          type="button"
          onClick={handleClick}
          className="flex min-h-[40px] w-full items-center gap-3 rounded-xl border border-[#FFD700]/30 bg-[#061735]/80 px-3 text-left text-xs font-medium text-[#FFD700] transition-colors hover:bg-[#0B2348]"
        >
          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{buttonLabel}</span>
        </button>
      )}

      {variant === 'settings' && (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#FFD700] px-4 py-2.5 text-sm font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {isInstallable
              ? 'Installer 2i AI Student'
              : isIOS
                ? 'Installer sur iPhone / iPad'
                : 'Installer 2i AI Student'}
          </span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-white/[0.12] bg-[#0B2348] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {isIOS || isAndroid ? (
                  <Smartphone className="h-5 w-5 shrink-0 text-[#FFD700]" aria-hidden="true" />
                ) : (
                  <Monitor className="h-5 w-5 shrink-0 text-[#FFD700]" aria-hidden="true" />
                )}
                <h3 id="pwa-install-title" className="text-base font-bold text-white">
                  Installer 2i AI Student
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fermer"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9FB3D1] hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {isInIframe && (
              <div className="mb-3 rounded-xl border border-[#FFD700]/25 bg-[#061735] p-3 text-xs leading-relaxed text-[#FFE48A]">
                Tu es actuellement dans un aperçu intégré. Ouvre directement l’adresse de
                l’application dans un nouvel onglet Chrome, Edge ou Safari pour déclencher
                l’installation.
              </div>
            )}

            {isIOS ? (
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
            ) : isAndroid ? (
              <ol className="space-y-2.5 text-xs leading-relaxed text-[#C3D1E6]">
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FFD700]/15 text-[11px] font-bold text-[#FFD700]">
                    1
                  </span>
                  <span>
                    Ouvre le menu <strong className="text-white">⋮</strong> en haut à droite de
                    Chrome ou Edge.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FFD700]/15 text-[11px] font-bold text-[#FFD700]">
                    2
                  </span>
                  <span>
                    Choisis <strong className="text-white">Installer l’application</strong> ou{' '}
                    <strong className="text-white">Ajouter à l’écran d’accueil</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FFD700]/15 text-[11px] font-bold text-[#FFD700]">
                    3
                  </span>
                  <span>
                    Valide pour lancer 2i AI Student comme une application native.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs leading-relaxed text-[#C3D1E6]">
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FFD700]/15 text-[11px] font-bold text-[#FFD700]">
                    1
                  </span>
                  <span>
                    Ouvre l’application dans <strong className="text-white">Chrome</strong> ou{' '}
                    <strong className="text-white">Edge</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FFD700]/15 text-[11px] font-bold text-[#FFD700]">
                    2
                  </span>
                  <span>
                    Clique sur l’icône d’installation dans la barre d’adresse (à droite de l’URL),
                    ou ouvre le menu <strong className="text-white">⋮</strong> →{' '}
                    <strong className="text-white">Installer 2i AI Student</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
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
