import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Image as ImageIcon,
  Info,
  RotateCcw,
} from 'lucide-react';
import type { ChatMessage, FontScale } from '../types';
import { formatFileSize } from '../services/fileUtils';
import { BrandLogo } from './BrandLogo';
import { MarkdownRenderer } from './MarkdownRenderer';
import { useVoiceReader } from '../modules/voice/useVoiceReader';
import { VoiceReadButton } from '../modules/voice/VoiceReadButton';

interface ChatViewProps {
  messages: ChatMessage[];
  isGenerating: boolean;
  customLogoUrl: string | null;
  fontScale: FontScale;
  onRetryLast: () => void;
  onOpenKnowledgeItem?: (id: string) => void;
}

const FONT_SCALE_CLASS: Record<FontScale, string> = {
  normal: 'text-[15px]',
  comfort: 'text-[16.5px]',
  large: 'text-[18px]',
};

export function ChatView({
  messages,
  isGenerating,
  customLogoUrl,
  fontScale,
  onRetryLast,
  onOpenKnowledgeItem,
}: ChatViewProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({});
  const [showScrollDown, setShowScrollDown] = useState(false);
  const shouldStickRef = useRef(true);
  const voice = useVoiceReader();

  const toggleSources = (messageId: string) => {
    setExpandedSources((prev) => ({
      ...prev,
      [messageId]: !prev[messageId],
    }));
  };

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isNearBottom = distanceFromBottom < 110;
    shouldStickRef.current = isNearBottom;
    setShowScrollDown(!isNearBottom);
  };

  useEffect(() => {
    if (shouldStickRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: isGenerating ? 'auto' : 'smooth' });
    }
  }, [messages, isGenerating]);

  const scrollToBottom = () => {
    shouldStickRef.current = true;
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleCopy = async (messageId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
    } catch {
      // Fallback for restricted clipboard contexts
      const textarea = document.createElement('textarea');
      textarea.value = content;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedId(messageId);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === messageId ? null : prev));
    }, 1800);
  };

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="scrollbar-navy flex-1 overflow-y-auto px-3.5 py-5 sm:px-6 sm:py-7"
      >
        <div className={`mx-auto flex w-full max-w-3xl flex-col gap-6 ${FONT_SCALE_CLASS[fontScale]}`}>
          {messages.map((message, idx) => {
            const isUser = message.role === 'user';
            const isLastMessage = idx === messages.length - 1;
            const isStreamingPlaceholder =
              !isUser && isGenerating && isLastMessage && !message.content && !message.isError;
            const citations = message.citations ?? [];
            const isSourcesOpen = Boolean(expandedSources[message.id]);

            if (isUser) {
              return (
                <div
                  key={message.id}
                  className="animate-fade-rise flex flex-col items-end gap-2"
                >
                  {message.attachments && message.attachments.length > 0 && (
                    <div className="flex max-w-[88%] flex-wrap justify-end gap-2">
                      {message.attachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center gap-2 rounded-xl border border-white/[0.1] bg-[#0B2348] px-3 py-2 text-xs text-[#C3D1E6]"
                        >
                          {att.mimeType.startsWith('image/') ? (
                            <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[#FFD700]" aria-hidden="true" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 shrink-0 text-[#FFD700]" aria-hidden="true" />
                          )}
                          <span className="max-w-[160px] truncate font-medium text-white">
                            {att.name}
                          </span>
                          <span className="text-[#9FB3D1] tabular-nums">
                            {formatFileSize(att.size)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {message.content && (
                    <div className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-tr-md bg-[#0B2348] px-4 py-3 leading-relaxed text-white sm:max-w-[78%] sm:px-5 sm:py-3.5">
                      {message.content}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div
                key={message.id}
                className="animate-fade-rise flex items-start gap-3 sm:gap-4"
              >
                <div className="mt-0.5 shrink-0">
                  <BrandLogo customLogoUrl={customLogoUrl} size={28} />
                </div>

                <div className="min-w-0 flex-1">
                  {message.isError ? (
                    <div
                      role="alert"
                      className="rounded-2xl border border-red-400/35 bg-red-950/35 px-4 py-3.5 text-sm leading-relaxed text-red-100"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertCircle
                          className="mt-0.5 h-4.5 w-4.5 shrink-0 text-red-300"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-red-200">
                            Impossible d’obtenir une réponse
                          </p>
                          <p className="mt-1 text-red-100/90">
                            {message.error || message.content}
                          </p>
                          {isLastMessage && !isGenerating && (
                            <button
                              type="button"
                              onClick={onRetryLast}
                              className="mt-3 inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-red-300/30 bg-red-500/15 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-red-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Réessayer</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : isStreamingPlaceholder ? (
                    <div
                      aria-live="polite"
                      className="flex min-h-[32px] items-center gap-2.5 py-1 text-sm text-[#9FB3D1]"
                    >
                      <span className="flex items-center gap-1.5" aria-hidden="true">
                        <span className="typing-dot-1 h-2 w-2 rounded-full bg-[#FFD700]" />
                        <span className="typing-dot-2 h-2 w-2 rounded-full bg-[#FFD700]" />
                        <span className="typing-dot-3 h-2 w-2 rounded-full bg-[#FFD700]" />
                      </span>
                      <span>2i AI Student consulte sa bibliothèque…</span>
                    </div>
                  ) : (
                    <>
                      {/* Subtle coverage banner for Partial (CAS 2) or Absent (CAS 3) */}
                      {message.coverage === 'partial' && (
                        <div className="mb-3 flex items-start gap-2 rounded-xl border border-[#FFD700]/25 bg-[#0B2348]/80 px-3.5 py-2.5 text-xs leading-relaxed text-[#E2EAF6]">
                          <AlertTriangle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FFD700]"
                            aria-hidden="true"
                          />
                          <span>
                            <strong className="font-semibold text-[#FFD700]">
                              Couverture partielle :
                            </strong>{' '}
                            seuls les éléments présents dans la bibliothèque sont détaillés.
                          </span>
                        </div>
                      )}

                      {message.coverage === 'absent' && citations.length === 0 && (
                        <div className="mb-2.5 flex items-center gap-2 text-xs text-[#9FB3D1]">
                          <Info className="h-3.5 w-3.5 shrink-0 text-[#FFD700]" aria-hidden="true" />
                          <span>Connaissance non disponible dans la bibliothèque validée</span>
                        </div>
                      )}

                      {message.coverage === 'ambiguous' && (
                        <div className="mb-2.5 flex items-center gap-2 text-xs text-[#9FB3D1]">
                          <Info className="h-3.5 w-3.5 shrink-0 text-[#FFD700]" aria-hidden="true" />
                          <span>Précision demandée avant réponse</span>
                        </div>
                      )}

                      <MarkdownRenderer content={message.content} />

                      {/* Traceability & Copy row */}
                      {!(isGenerating && isLastMessage) && message.content && (
                        <div className="mt-3 space-y-2.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <button
                              type="button"
                              onClick={() => handleCopy(message.id, message.content)}
                              aria-label="Copier la réponse"
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#9FB3D1] transition-colors hover:bg-[#0B2348] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
                            >
                              {copiedId === message.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-[#FFD700]" aria-hidden="true" />
                                  <span className="text-[#FFD700]">Copié</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Copier</span>
                                </>
                              )}
                            </button>

                            <VoiceReadButton
                              messageId={message.id}
                              content={message.content}
                              voice={voice}
                            />

                            {citations.length > 0 && (
                              <button
                                type="button"
                                onClick={() => toggleSources(message.id)}
                                aria-expanded={isSourcesOpen}
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#C3D1E6] transition-colors hover:bg-[#0B2348] hover:text-[#FFD700] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
                              >
                                <BookOpen className="h-3.5 w-3.5 text-[#FFD700]" aria-hidden="true" />
                                <span>
                                  {citations.length}{' '}
                                  {citations.length > 1 ? 'sources utilisées' : 'source utilisée'}
                                </span>
                                {isSourcesOpen ? (
                                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                              </button>
                            )}
                          </div>

                          {voice.activeMessageId === message.id && voice.hasFrenchVoice === false && (
                            <p className="text-[11px] text-[#9FB3D1]">
                              Aucune voix française détectée sur cet appareil : le navigateur utilisera sa voix par défaut.
                            </p>
                          )}

                          {voice.error && voice.errorMessageId === message.id && (
                            <p role="status" className="text-[11px] text-amber-200/90">
                              {voice.error}
                            </p>
                          )}

                          {/* Expandable traceability details */}
                          {citations.length > 0 && isSourcesOpen && (
                            <div className="rounded-xl border border-white/[0.1] bg-[#0B2348]/70 p-3.5 text-xs">
                              <ul className="divide-y divide-white/[0.08]">
                                {citations.map((cit) => (
                                  <li key={cit.id} className="py-2.5 first:pt-0 last:pb-0">
                                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                                      {onOpenKnowledgeItem ? (
                                        <button
                                          type="button"
                                          onClick={() => onOpenKnowledgeItem(cit.id)}
                                          className="text-left font-semibold text-white transition-colors hover:text-[#FFD700] focus-visible:outline-none focus-visible:underline"
                                        >
                                          {cit.title}
                                        </button>
                                      ) : (
                                        <span className="font-semibold text-white">
                                          {cit.title}
                                        </span>
                                      )}
                                      <span className="font-mono text-[11px] text-[#FFD700]">
                                        {cit.code}
                                      </span>
                                    </div>
                                    <p className="mt-1 leading-relaxed text-[#9FB3D1]">
                                      <span>{cit.domainName}</span>
                                      <span aria-hidden="true"> · </span>
                                      <span>{cit.chapter}</span>
                                      <span aria-hidden="true"> · </span>
                                      <span className="font-mono text-[11px] text-[#C3D1E6]">
                                        Réf. {cit.sourceReference}
                                      </span>
                                      {cit.isTestData && (
                                        <>
                                          <span aria-hidden="true"> · </span>
                                          <span className="text-[#FFD700]/90">
                                            Donnée de test fictive
                                          </span>
                                        </>
                                      )}
                                    </p>
                                    {cit.sourceDocumentName && (
                                      <p className="mt-1 text-[11px] text-[#C3D1E6]">
                                        Document : <span className="font-medium text-white">{cit.sourceDocumentName}</span>
                                        {cit.sourcePage ? ` · p. ${cit.sourcePage}` : ''}
                                      </p>
                                    )}
                                    {cit.sourceAttribution && (
                                      <p className="mt-1 font-mono text-[11px] text-[#FFD700]/90">
                                        {cit.sourceAttribution}
                                      </p>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}

          <div ref={bottomRef} className="h-2 shrink-0" />
        </div>
      </div>

      {/* Scroll to bottom button when user scrolls up */}
      {showScrollDown && (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label="Aller au dernier message"
          className="absolute right-4 bottom-4 flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.15] bg-[#0B2348] text-[#FFD700] shadow-lg shadow-black/40 transition-transform duration-150 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700] sm:right-6"
        >
          <ArrowDown className="h-4.5 w-4.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
