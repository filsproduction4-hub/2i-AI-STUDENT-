import { useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Download,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Conversation, FontScale, UserSettings } from '../types';
import { logoFileToDataUrl } from '../services/fileUtils';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: UserSettings;
  conversationCount: number;
  conversations: Conversation[];
  onUpdateSettings: (next: Partial<UserSettings>) => void;
  onClearHistory: () => void;
  onBackToChat: () => void;
}

const FONT_OPTIONS: Array<{ value: FontScale; label: string; sample: string }> = [
  { value: 'normal', label: 'Normal', sample: 'Aa' },
  { value: 'comfort', label: 'Confort', sample: 'Aa' },
  { value: 'large', label: 'Grand', sample: 'Aa' },
];

export function SettingsView({
  settings,
  conversationCount,
  conversations,
  onUpdateSettings,
  onClearHistory,
  onBackToChat,
}: SettingsViewProps) {
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [logoSaved, setLogoSaved] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [historyCleared, setHistoryCleared] = useState(false);

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setLogoError(null);
    setLogoSaved(false);
    try {
      const dataUrl = await logoFileToDataUrl(file);
      onUpdateSettings({ customLogoDataUrl: dataUrl });
      setLogoSaved(true);
      window.setTimeout(() => setLogoSaved(false), 2500);
    } catch (err) {
      setLogoError(
        err instanceof Error ? err.message : "Impossible d'importer ce fichier image.",
      );
    }
  };

  const handleRestoreLogo = () => {
    setLogoError(null);
    onUpdateSettings({ customLogoDataUrl: null });
    setLogoSaved(false);
  };

  const handleExportHistory = () => {
    const blob = new Blob([JSON.stringify(conversations, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `2i-ai-student-conversations-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleConfirmClear = () => {
    onClearHistory();
    setConfirmClear(false);
    setHistoryCleared(true);
    window.setTimeout(() => setHistoryCleared(false), 2500);
  };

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

        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Paramètres
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#9FB3D1]">
          Personnalise l’identité visuelle et le confort de lecture de ton espace 2i AI Student.
        </p>

        {/* PWA Installation section */}
        <section className="mt-8 rounded-2xl border border-white/[0.09] bg-[#0B2348]/70 p-5 sm:p-6">
          <h2 className="text-base font-semibold text-white">Installer sur ton appareil</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#9FB3D1]">
            Installe 2i AI Student sur ton téléphone, ta tablette ou ton ordinateur pour y accéder
            en plein écran comme une application native, même avec une connexion instable.
          </p>
          <div className="mt-4">
            <PWAInstallButton variant="settings" />
          </div>
        </section>

        {/* Logo import slot */}
        <section className="mt-5 rounded-2xl border border-white/[0.09] bg-[#0B2348]/70 p-5 sm:p-6">
          <h2 className="text-base font-semibold text-white">Logo de l’application</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#9FB3D1]">
            Le logo officiel 2i AI Student est appliqué partout. Tu peux aussi importer une image
            personnalisée (PNG, JPG, WebP ou SVG, max 2 Mo) si tu le souhaites.
          </p>

          <div className="mt-5 flex flex-col items-start gap-5 sm:flex-row sm:items-center">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-white/[0.12] bg-[#061735]">
              <BrandLogo customLogoUrl={settings.customLogoDataUrl} size={56} />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={handleLogoUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#FFD700] px-4 py-2.5 text-sm font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Importer un logo</span>
              </button>

              {settings.customLogoDataUrl && (
                <button
                  type="button"
                  onClick={handleRestoreLogo}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/[0.14] px-4 py-2.5 text-sm font-medium text-[#C3D1E6] transition-colors hover:bg-[#061735] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Logo par défaut</span>
                </button>
              )}
            </div>
          </div>

          {logoSaved && (
            <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-[#FFD700]">
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Logo importé et appliqué sur cet appareil.</span>
            </p>
          )}
          {logoError && (
            <p role="alert" className="mt-3 flex items-center gap-1.5 text-xs text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{logoError}</span>
            </p>
          )}
        </section>

        {/* Reading font size */}
        <section className="mt-5 rounded-2xl border border-white/[0.09] bg-[#0B2348]/70 p-5 sm:p-6">
          <h2 className="text-base font-semibold text-white">Taille du texte</h2>
          <p className="mt-1.5 text-sm text-[#9FB3D1]">
            Ajuste la lisibilité des réponses et des formules sur ton écran.
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#061735] p-1">
            {FONT_OPTIONS.map((opt) => {
              const active = settings.fontScale === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onUpdateSettings({ fontScale: opt.value })}
                  aria-pressed={active}
                  className={`flex min-h-[44px] flex-col items-center justify-center rounded-lg px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700] ${
                    active
                      ? 'bg-[#FFD700] text-[#061735]'
                      : 'text-[#C3D1E6] hover:text-white'
                  }`}
                >
                  <span
                    className={`font-semibold leading-none ${
                      opt.value === 'normal'
                        ? 'text-sm'
                        : opt.value === 'comfort'
                          ? 'text-base'
                          : 'text-lg'
                    }`}
                  >
                    {opt.sample}
                  </span>
                  <span className="mt-1">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Local conversation storage management */}
        <section className="mt-5 rounded-2xl border border-white/[0.09] bg-[#0B2348]/70 p-5 sm:p-6">
          <h2 className="text-base font-semibold text-white">Données locales</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#9FB3D1]">
            Dans cette première version, tes conversations sont sauvegardées localement sur
            cet appareil ({conversationCount}{' '}
            {conversationCount > 1 ? 'conversations' : 'conversation'}). Un stockage serveur
            dédié sera connecté ultérieurement.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportHistory}
              disabled={conversationCount === 0}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/[0.14] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#061735] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Exporter (JSON)</span>
            </button>

            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                disabled={conversationCount === 0}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-red-400/30 px-4 py-2.5 text-sm font-medium text-red-200 transition-colors hover:bg-red-500/15 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Effacer l’historique</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleConfirmClear}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500"
                >
                  Confirmer la suppression
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-white/[0.14] px-4 py-2.5 text-sm font-medium text-[#C3D1E6] hover:text-white"
                >
                  Annuler
                </button>
              </div>
            )}
          </div>

          {historyCleared && (
            <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-[#FFD700]">
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Historique local effacé.</span>
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
