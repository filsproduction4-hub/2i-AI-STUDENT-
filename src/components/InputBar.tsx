import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import {
  AlertCircle,
  ArrowUp,
  FileText,
  Image as ImageIcon,
  LogIn,
  Mic,
  MicOff,
  Paperclip,
  Square,
  X,
} from 'lucide-react';
import type { Attachment, ChatQuotaStatus } from '../types';
import {
  fileToAttachment,
  formatFileSize,
  MAX_ATTACHMENTS_PER_MESSAGE,
} from '../services/fileUtils';

interface InputBarProps {
  isGenerating: boolean;
  quota?: ChatQuotaStatus | null;
  focusSignal?: number;
  onOpenAuthModal?: () => void;
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop: () => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognition(): SpeechRecognitionConstructor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function InputBar({
  isGenerating,
  quota,
  focusSignal,
  onOpenAuthModal,
  onSend,
  onStop,
}: InputBarProps) {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Auto-resize textarea for long questions
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [text]);

  useEffect(() => {
    if (focusSignal && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [focusSignal]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const showNotice = (message: string) => {
    setNotice(message);
    window.setTimeout(() => {
      setNotice((prev) => (prev === message ? null : prev));
    }, 4500);
  };

  const isQuotaBlocked = Boolean(quota && !quota.authenticated && quota.blocked);
  const canSend =
    (text.trim().length > 0 || attachments.length > 0) && !isGenerating && !isQuotaBlocked;

  const handleSubmit = () => {
    if (isQuotaBlocked) {
      onOpenAuthModal?.();
      return;
    }
    if (!canSend) return;
    if (isRecording) {
      recognitionRef.current?.stop();
      setIsRecording(false);
    }
    onSend(text, attachments);
    setText('');
    setAttachments([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = MAX_ATTACHMENTS_PER_MESSAGE - attachments.length;
    if (remainingSlots <= 0) {
      showNotice(`Maximum ${MAX_ATTACHMENTS_PER_MESSAGE} fichiers par question.`);
      return;
    }

    const toProcess = files.slice(0, remainingSlots);
    const next: Attachment[] = [];

    for (const file of toProcess) {
      try {
        const attachment = await fileToAttachment(file);
        next.push(attachment);
      } catch (err) {
        showNotice(err instanceof Error ? err.message : 'Erreur de lecture du fichier.');
      }
    }

    if (next.length > 0) {
      setAttachments((prev) => [...prev, ...next]);
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  };

  const toggleRecording = () => {
    if (isRecording) {
      recognitionRef.current?.stop();
      setIsRecording(false);
      return;
    }

    const SpeechRec = getSpeechRecognition();
    if (!SpeechRec) {
      showNotice(
        "La dictée vocale n'est pas prise en charge par ce navigateur. Utilise Chrome sur Android ou saisis ta question.",
      );
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = 'fr-FR';
      recognition.continuous = false;
      recognition.interimResults = true;

      const baseText = text.trim() ? `${text.trim()} ` : '';

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i += 1) {
          transcript += event.results[i][0]?.transcript ?? '';
        }
        setText(`${baseText}${transcript}`);
      };

      recognition.onerror = (event) => {
        setIsRecording(false);
        if (event.error === 'not-allowed') {
          showNotice("L'accès au microphone a été refusé. Autorise-le dans les réglages du navigateur.");
        } else if (event.error && event.error !== 'no-speech' && event.error !== 'aborted') {
          showNotice('Impossible de capter la voix pour le moment.');
        }
      };

      recognition.onend = () => {
        setIsRecording(false);
      };

      recognitionRef.current = recognition;
      setIsRecording(true);
      recognition.start();
    } catch {
      setIsRecording(false);
      showNotice('Impossible de démarrer le microphone.');
    }
  };

  return (
    <div className="safe-bottom shrink-0 bg-gradient-to-t from-[#061735] via-[#061735] to-[#061735]/80 px-3 pt-2 sm:px-5 sm:pt-3">
      <div className="mx-auto w-full max-w-3xl">
        {/* Inline validation / voice notice */}
        {notice && (
          <div
            role="status"
            className="mb-2 flex items-center gap-2 rounded-xl border border-[#FFD700]/30 bg-[#0B2348] px-3.5 py-2 text-xs text-[#E2EAF6]"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-[#FFD700]" aria-hidden="true" />
            <span className="flex-1">{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Fermer le message"
              className="rounded p-1 text-[#9FB3D1] hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Attached files strip */}
        {attachments.length > 0 && (
          <div className="scrollbar-navy mb-2 flex gap-2 overflow-x-auto pb-1">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex shrink-0 items-center gap-2 rounded-xl border border-white/[0.12] bg-[#0B2348] py-1.5 pr-1.5 pl-2.5 text-xs"
              >
                {att.previewUrl ? (
                  <img
                    src={att.previewUrl}
                    alt={att.name}
                    className="h-7 w-7 rounded-md object-cover"
                  />
                ) : att.mimeType.startsWith('image/') ? (
                  <ImageIcon className="h-4 w-4 shrink-0 text-[#FFD700]" aria-hidden="true" />
                ) : (
                  <FileText className="h-4 w-4 shrink-0 text-[#FFD700]" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <div className="max-w-[130px] truncate font-medium text-white">{att.name}</div>
                  <div className="text-[10px] text-[#9FB3D1] tabular-nums">
                    {formatFileSize(att.size)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeAttachment(att.id)}
                  aria-label={`Retirer ${att.name}`}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#9FB3D1] transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Guest daily limit reached banner */}
        {isQuotaBlocked && (
          <div
            role="alert"
            className="mb-2.5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FFD700]/40 bg-[#0B2348] px-4 py-3 text-xs text-[#E2EAF6]"
          >
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-[#FFD700]">
                Limite quotidienne atteinte ({quota?.limit ?? 20} / {quota?.limit ?? 20})
              </p>
              <p className="mt-0.5 text-[#9FB3D1]">
                Tu as utilisé tes {quota?.limit ?? 20} questions gratuites aujourd’hui. Crée un compte pour poser des questions illimitées et conserver ton historique. Le reste de l’application reste accessible.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#FFD700] px-3.5 text-xs font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D]"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Créer un compte / Connexion</span>
            </button>
          </div>
        )}

        {/* Subtle daily quota indicator for guests only */}
        {quota &&
          !quota.authenticated &&
          !isQuotaBlocked &&
          typeof quota.remaining === 'number' &&
          typeof quota.limit === 'number' && (
          <div className="mb-1.5 flex items-center justify-between px-2 text-[11px] text-[#9FB3D1]">
            <span className="tabular-nums">
              {quota.remaining} / {quota.limit} {quota.remaining <= 1 ? 'question restante' : 'questions restantes'} aujourd’hui
            </span>
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="font-medium text-[#FFD700] transition-colors hover:text-[#FFE44D]"
            >
              Questions illimitées avec un compte
            </button>
          </div>
        )}

        {/* Main rounded composer */}
        <div className="flex items-end gap-1.5 rounded-[26px] border border-white/[0.12] bg-[#0B2348] p-1.5 shadow-xl shadow-black/25 transition-colors focus-within:border-[#FFD700]/55 sm:gap-2 sm:p-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.md,image/png,image/jpeg,image/webp,application/pdf,text/plain,text/csv,text/markdown"
            onChange={handleFileSelect}
            className="hidden"
          />

          {/* Attach file button */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isGenerating}
            aria-label="Joindre un fichier"
            title="Joindre un fichier (PDF, image, texte)"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#C3D1E6] transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
          >
            <Paperclip className="h-5 w-5" aria-hidden="true" />
          </button>

          {/* Auto-expanding question input */}
          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            disabled={isQuotaBlocked}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              isQuotaBlocked
                ? 'Crée un compte ou connecte-toi pour poser de nouvelles questions…'
                : isRecording
                  ? 'Écoute en cours… parle maintenant'
                  : 'Pose ta question…'
            }
            aria-label="Champ de saisie de question"
            className="scrollbar-navy max-h-[168px] min-h-[44px] flex-1 resize-none bg-transparent py-2.5 text-[15px] leading-snug text-white placeholder:text-[#9FB3D1]/75 focus:outline-none disabled:opacity-60"
          />

          {/* Microphone button */}
          <button
            type="button"
            onClick={toggleRecording}
            disabled={isGenerating}
            aria-label={isRecording ? 'Arrêter la dictée vocale' : 'Dicter une question'}
            aria-pressed={isRecording}
            title={isRecording ? 'Arrêter la dictée' : 'Dictée vocale'}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700] ${
              isRecording
                ? 'bg-red-500/20 text-red-300 ring-1 ring-red-400/50'
                : 'text-[#C3D1E6] hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            {isRecording ? (
              <MicOff className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Mic className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          {/* Send or Stop button */}
          {isGenerating ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Arrêter la génération"
              title="Arrêter la génération"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/[0.12] text-[#FFD700] transition-colors hover:bg-white/[0.2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
            >
              <Square className="h-4 w-4 fill-current" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!canSend}
              aria-label="Envoyer la question"
              title="Envoyer"
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                canSend
                  ? 'bg-[#FFD700] text-[#061735] hover:bg-[#FFE44D]'
                  : 'bg-white/[0.08] text-[#9FB3D1]/50'
              }`}
            >
              <ArrowUp className="h-5 w-5 stroke-[2.4]" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
