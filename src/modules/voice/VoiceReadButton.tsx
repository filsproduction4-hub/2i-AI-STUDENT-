import { Pause, Play, Square, Volume2 } from 'lucide-react';
import {
  VOICE_SPEED_OPTIONS,
  type VoiceReaderState,
  type VoiceSpeed,
} from './useVoiceReader';

interface VoiceReadButtonProps {
  messageId: string;
  content: string;
  voice: VoiceReaderState;
}

export function VoiceReadButton({ messageId, content, voice }: VoiceReadButtonProps) {
  if (!voice.isSupported) {
    return (
      <span
        title="Lecture vocale indisponible sur ce navigateur"
        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-[#9FB3D1]/60"
      >
        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="sr-only">Audio indisponible</span>
      </span>
    );
  }

  const isActive = voice.activeMessageId === messageId;
  const isPlaying = isActive && voice.status === 'playing';
  const isPaused = isActive && voice.status === 'paused';

  const handleSpeedCycle = () => {
    const idx = VOICE_SPEED_OPTIONS.indexOf(voice.rate);
    const next: VoiceSpeed =
      VOICE_SPEED_OPTIONS[(idx + 1) % VOICE_SPEED_OPTIONS.length] ?? 1;
    voice.setRate(next);
  };

  if (!isActive) {
    return (
      <button
        type="button"
        onClick={() => voice.play(messageId, content)}
        aria-label="Lire la réponse à voix haute"
        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#9FB3D1] transition-colors hover:bg-[#0B2348] hover:text-[#FFD700] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
      >
        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Lire</span>
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label="Contrôles de lecture vocale 2i Voice"
      className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#FFD700]/30 bg-[#0B2348] px-1.5 py-1"
    >
      {isPlaying ? (
        <button
          type="button"
          onClick={voice.pause}
          aria-label="Mettre en pause la lecture"
          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#FFD700]/15 px-2.5 py-1 text-xs font-semibold text-[#FFD700] transition-colors hover:bg-[#FFD700]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
        >
          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Pause</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={isPaused ? voice.resume : () => voice.play(messageId, content)}
          aria-label="Reprendre la lecture"
          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#FFD700] px-2.5 py-1 text-xs font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reprendre</span>
        </button>
      )}

      <button
        type="button"
        onClick={voice.stop}
        aria-label="Arrêter la lecture"
        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#C3D1E6] transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
      >
        <Square className="h-3 w-3 fill-current" aria-hidden="true" />
        <span>Arrêter</span>
      </button>

      <button
        type="button"
        onClick={handleSpeedCycle}
        aria-label={`Vitesse de lecture actuelle : ${voice.rate} fois. Cliquer pour changer.`}
        title="Changer la vitesse de lecture"
        className="inline-flex min-h-[32px] min-w-[44px] items-center justify-center rounded-lg border border-white/[0.12] bg-[#061735] px-2 py-1 font-mono text-[11px] font-semibold text-[#FFD700] transition-colors hover:border-[#FFD700]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700] tabular-nums"
      >
        {String(voice.rate).replace('.', ',')}×
      </button>
    </div>
  );
}
