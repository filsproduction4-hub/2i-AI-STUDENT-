import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeTextForSpeech, splitTextIntoSpeechChunks } from './textNormalizer';

export type VoiceStatus = 'idle' | 'playing' | 'paused';

export const VOICE_SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const;
export type VoiceSpeed = (typeof VOICE_SPEED_OPTIONS)[number];

const SPEED_STORAGE_KEY = '2i-voice-rate';

function loadSavedSpeed(): VoiceSpeed {
  try {
    const raw = window.localStorage.getItem(SPEED_STORAGE_KEY);
    const parsed = Number(raw);
    if (VOICE_SPEED_OPTIONS.includes(parsed as VoiceSpeed)) {
      return parsed as VoiceSpeed;
    }
  } catch {
    // Ignore restricted storage contexts
  }
  return 1;
}

function saveSpeed(speed: VoiceSpeed): void {
  try {
    window.localStorage.setItem(SPEED_STORAGE_KEY, String(speed));
  } catch {
    // Ignore restricted storage contexts
  }
}

function pickPreferredFrenchVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;

  const frenchVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('fr'));
  if (frenchVoices.length === 0) return null;

  // Prefer local/natural French voices (fr-FR, then African French variants, then any fr-*)
  const score = (v: SpeechSynthesisVoice): number => {
    const lang = v.lang.toLowerCase();
    const name = v.name.toLowerCase();
    let s = 0;
    if (lang === 'fr-fr') s += 40;
    else if (lang.startsWith('fr-cm') || lang.startsWith('fr-cg') || lang.startsWith('fr-ga') || lang.startsWith('fr-td') || lang.startsWith('fr-cf') || lang.startsWith('fr-gq') || lang.startsWith('fr-cd')) s += 38;
    else if (lang.startsWith('fr-')) s += 25;
    if (v.localService) s += 10;
    if (v.default) s += 5;
    if (name.includes('natural') || name.includes('google') || name.includes('france')) s += 4;
    return s;
  };

  return [...frenchVoices].sort((a, b) => score(b) - score(a))[0] ?? null;
}

export interface VoiceReaderState {
  isSupported: boolean;
  hasFrenchVoice: boolean | null;
  activeMessageId: string | null;
  status: VoiceStatus;
  rate: VoiceSpeed;
  error: string | null;
  errorMessageId: string | null;
  play: (messageId: string, content: string) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  setRate: (nextRate: VoiceSpeed) => void;
}

export function useVoiceReader(): VoiceReaderState {
  const isSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [rate, setRateState] = useState<VoiceSpeed>(() =>
    typeof window !== 'undefined' ? loadSavedSpeed() : 1,
  );
  const [hasFrenchVoice, setHasFrenchVoice] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorMessageId, setErrorMessageId] = useState<string | null>(null);

  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const chunksRef = useRef<string[]>([]);
  const chunkIndexRef = useRef(0);
  const rateRef = useRef<VoiceSpeed>(rate);
  const activeIdRef = useRef<string | null>(null);
  const sessionTokenRef = useRef(0);

  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);

  const refreshVoices = useCallback(() => {
    if (!isSupported) return;
    try {
      const voices = window.speechSynthesis.getVoices();
      if (voices.length === 0) return;
      const preferred = pickPreferredFrenchVoice(voices);
      voiceRef.current = preferred;
      setHasFrenchVoice(Boolean(preferred));
    } catch {
      setHasFrenchVoice(null);
    }
  }, [isSupported]);

  useEffect(() => {
    if (!isSupported) return;
    refreshVoices();
    const synth = window.speechSynthesis;
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', refreshVoices);
      return () => {
        synth.removeEventListener('voiceschanged', refreshVoices);
      };
    }
    synth.onvoiceschanged = refreshVoices;
    return () => {
      if (synth.onvoiceschanged === refreshVoices) {
        synth.onvoiceschanged = null;
      }
    };
  }, [isSupported, refreshVoices]);

  const resetInternalState = useCallback(() => {
    sessionTokenRef.current += 1;
    chunksRef.current = [];
    chunkIndexRef.current = 0;
    activeIdRef.current = null;
    setActiveMessageId(null);
    setStatus('idle');
  }, []);

  const stop = useCallback(() => {
    if (!isSupported) return;
    resetInternalState();
    setError(null);
    setErrorMessageId(null);
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore browser quirks when canceling idle queue
    }
  }, [isSupported, resetInternalState]);

  const speakCurrentChunk = useCallback(
    (token: number) => {
      if (!isSupported || sessionTokenRef.current !== token) return;
      const chunks = chunksRef.current;
      const idx = chunkIndexRef.current;

      if (idx >= chunks.length) {
        resetInternalState();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(chunks[idx]);
      utterance.lang = voiceRef.current?.lang || 'fr-FR';
      if (voiceRef.current) {
        utterance.voice = voiceRef.current;
      }
      utterance.rate = rateRef.current;
      utterance.pitch = 1;

      utterance.onstart = () => {
        if (sessionTokenRef.current !== token) return;
        setStatus('playing');
      };

      utterance.onend = () => {
        if (sessionTokenRef.current !== token) return;
        chunkIndexRef.current += 1;
        if (chunkIndexRef.current < chunksRef.current.length) {
          speakCurrentChunk(token);
        } else {
          resetInternalState();
        }
      };

      utterance.onerror = (event) => {
        if (sessionTokenRef.current !== token) return;
        // 'canceled' and 'interrupted' occur naturally on Stop/Restart/Speed change
        if (event.error === 'canceled' || event.error === 'interrupted') return;
        setErrorMessageId(activeIdRef.current);
        setError('La lecture vocale a été interrompue par le navigateur.');
        resetInternalState();
      };

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        setErrorMessageId(activeIdRef.current);
        setError('Impossible de démarrer la synthèse vocale sur cet appareil.');
        resetInternalState();
      }
    },
    [isSupported, resetInternalState],
  );

  const play = useCallback(
    (messageId: string, content: string) => {
      if (!isSupported) {
        setErrorMessageId(messageId);
        setError('La lecture vocale n’est pas prise en charge par ce navigateur.');
        return;
      }

      const normalized = normalizeTextForSpeech(content);
      const chunks = splitTextIntoSpeechChunks(normalized);
      if (chunks.length === 0) return;

      // Refresh voices right before speaking in case Android loaded them lazily
      refreshVoices();

      // Cancel any previous utterance cleanly before starting the new session
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }

      sessionTokenRef.current += 1;
      const token = sessionTokenRef.current;
      chunksRef.current = chunks;
      chunkIndexRef.current = 0;
      activeIdRef.current = messageId;
      setActiveMessageId(messageId);
      setStatus('playing');
      setError(null);
      setErrorMessageId(null);

      // Slight tick avoids Chromium bug where speak() immediately after cancel() is dropped
      window.setTimeout(() => {
        if (sessionTokenRef.current === token) {
          speakCurrentChunk(token);
        }
      }, 30);
    },
    [isSupported, refreshVoices, speakCurrentChunk],
  );

  const pause = useCallback(() => {
    if (!isSupported || !activeIdRef.current) return;
    try {
      if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
        window.speechSynthesis.pause();
        setStatus('paused');
      }
    } catch {
      // Fallback: Android WebViews sometimes ignore pause()
      stop();
    }
  }, [isSupported, stop]);

  const resume = useCallback(() => {
    if (!isSupported || !activeIdRef.current) return;
    try {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
        setStatus('playing');
      } else if (chunksRef.current.length > 0) {
        // Restart current chunk cleanly if browser dropped paused queue
        const token = sessionTokenRef.current;
        setStatus('playing');
        speakCurrentChunk(token);
      }
    } catch {
      const token = sessionTokenRef.current;
      setStatus('playing');
      speakCurrentChunk(token);
    }
  }, [isSupported, speakCurrentChunk]);

  const setRate = useCallback(
    (nextRate: VoiceSpeed) => {
      setRateState(nextRate);
      rateRef.current = nextRate;
      saveSpeed(nextRate);

      // If actively speaking, seamlessly restart the current chunk at the new speed
      if (isSupported && activeIdRef.current && chunksRef.current.length > 0) {
        const currentId = activeIdRef.current;
        const currentChunks = chunksRef.current;
        const currentIdx = chunkIndexRef.current;
        const wasPaused = status === 'paused';

        sessionTokenRef.current += 1;
        const token = sessionTokenRef.current;
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }

        if (!wasPaused) {
          activeIdRef.current = currentId;
          chunksRef.current = currentChunks;
          chunkIndexRef.current = currentIdx;
          setActiveMessageId(currentId);
          setStatus('playing');
          window.setTimeout(() => {
            if (sessionTokenRef.current === token) {
              speakCurrentChunk(token);
            }
          }, 30);
        }
      }
    },
    [isSupported, speakCurrentChunk, status],
  );

  // Stop speech cleanly when ChatView unmounts (page switch, new chat, logout)
  useEffect(() => {
    return () => {
      if (isSupported) {
        sessionTokenRef.current += 1;
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [isSupported]);

  return {
    isSupported,
    hasFrenchVoice,
    activeMessageId,
    status,
    rate,
    error,
    errorMessageId,
    play,
    pause,
    resume,
    stop,
    setRate,
  };
}
