import type { AiProvider, AiStreamEvent, ChatQuotaStatus, SendMessageParams } from '../types';
import { getCurrentFirebaseIdToken } from '../lib/firebase';
import { getAuthToken } from './teacherClient';

/**
 * Resolves the API base URL.
 * - Same-origin Express backend during local / AI Studio execution (empty string).
 * - External Cloudflare Workers URL when VITE_API_BASE_URL is defined at build time.
 */
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

function parseSseBlock(block: string): AiStreamEvent | null {
  const lines = block.split('\n');
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trim());
    }
  }

  if (dataLines.length === 0) return null;
  const raw = dataLines.join('\n');
  if (!raw || raw === '[DONE]') return { type: 'done' };

  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;

    // Standard format from our Express backend
    if (parsed.type === 'meta') {
      return {
        type: 'meta',
        coverage: parsed.coverage as AiStreamEvent extends { type: 'meta'; coverage?: infer C } ? C : never,
        detectedDomain:
          typeof parsed.detectedDomain === 'string' || parsed.detectedDomain === null
            ? (parsed.detectedDomain as string | null)
            : undefined,
        searchMode:
          parsed.searchMode === 'hybrid_vector_lexical' ||
          parsed.searchMode === 'hybrid_lexical_graph'
            ? parsed.searchMode
            : undefined,
        citations: Array.isArray(parsed.citations) ? parsed.citations : undefined,
        missingAspects: Array.isArray(parsed.missingAspects)
          ? (parsed.missingAspects as string[])
          : undefined,
        usedAttachmentAnalysis: Boolean(parsed.usedAttachmentAnalysis),
      };
    }
    if (parsed.type === 'quota') {
      return {
        type: 'quota',
        authenticated: Boolean(parsed.authenticated),
        unlimited: Boolean(parsed.unlimited),
        limit: typeof parsed.limit === 'number' ? parsed.limit : null,
        used: typeof parsed.used === 'number' ? parsed.used : 0,
        remaining: typeof parsed.remaining === 'number' ? parsed.remaining : null,
        resetDate: typeof parsed.resetDate === 'string' ? parsed.resetDate : '',
        blocked: Boolean(parsed.blocked),
      };
    }
    if (parsed.type === 'delta' && typeof parsed.text === 'string') {
      return { type: 'delta', text: parsed.text };
    }
    if (parsed.type === 'done') {
      return { type: 'done' };
    }
    if (parsed.type === 'error' && typeof parsed.message === 'string') {
      const quota =
        parsed.quota && typeof parsed.quota === 'object'
          ? (parsed.quota as ChatQuotaStatus)
          : undefined;
      return {
        type: 'error',
        code: typeof parsed.code === 'string' ? parsed.code : undefined,
        message: parsed.message,
        quota,
      };
    }

    // Raw Gemini Interactions SSE passthrough (Cloudflare Worker compatibility)
    if (
      parsed.event_type === 'step.delta' &&
      parsed.delta &&
      typeof parsed.delta === 'object'
    ) {
      const delta = parsed.delta as Record<string, unknown>;
      if (delta.type === 'text' && typeof delta.text === 'string') {
        return { type: 'delta', text: delta.text };
      }
    }
    if (parsed.event_type === 'interaction.completed') {
      return { type: 'done' };
    }
  } catch {
    return null;
  }

  return null;
}

class GeminiBackendProvider implements AiProvider {
  readonly id = 'gemini-backend-sse';

  async streamMessage(
    params: SendMessageParams,
    onEvent: (event: AiStreamEvent) => void,
  ): Promise<void> {
    const endpoint = `${API_BASE_URL}/api/chat`;
    const timeoutController = new AbortController();
    let timedOut = false;

    const onExternalAbort = () => timeoutController.abort();
    params.signal?.addEventListener('abort', onExternalAbort, { once: true });

    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      timeoutController.abort();
    }, 40_000);

    let response: Response;
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      const authToken = getAuthToken() || (await getCurrentFirebaseIdToken());
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: params.message,
          history: params.history,
          attachments: params.attachments.map((att) => ({
            name: att.name,
            mimeType: att.mimeType,
            dataBase64: att.dataBase64,
            textContent: att.textContent,
          })),
        }),
        signal: timeoutController.signal,
      });
    } catch (err) {
      window.clearTimeout(timeoutId);
      params.signal?.removeEventListener('abort', onExternalAbort);
      if (timedOut) {
        console.error('[2i-client] Timeout lors de la requête vers /api/chat');
        onEvent({
          type: 'error',
          code: 'CLIENT_TIMEOUT',
          message: 'Le serveur a mis trop de temps à répondre. Réessaie dans quelques instants.',
        });
        return;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        onEvent({ type: 'done' });
        return;
      }
      console.error('[2i-client] Erreur réseau vers', endpoint, err);
      onEvent({
        type: 'error',
        code: 'NETWORK_ERROR',
        message:
          'Impossible de joindre le serveur. Vérifie ta connexion Internet et réessaie.',
      });
      return;
    }

    if (!response.ok) {
      window.clearTimeout(timeoutId);
      params.signal?.removeEventListener('abort', onExternalAbort);
      let message = 'Une erreur serveur est survenue. Réessaie dans un instant.';
      let code = `HTTP_${response.status}`;
      let quota: ChatQuotaStatus | undefined;
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        try {
          const errorJson = (await response.json()) as {
            code?: string;
            message?: string;
            quota?: ChatQuotaStatus;
          };
          if (errorJson.message) message = errorJson.message;
          if (errorJson.code) code = errorJson.code;
          if (errorJson.quota) quota = errorJson.quota;
        } catch {
          message = `Réponse JSON invalide du serveur (HTTP ${response.status}).`;
        }
      } else if (response.status === 404 || response.status === 405 || response.status === 501) {
        message =
          `L'endpoint /api/chat n'est pas joignable en mode API (HTTP ${response.status}). ` +
          'Vérifie le routage du Worker Cloudflare ou la variable VITE_API_BASE_URL.';
      } else {
        message = `Erreur serveur sur /api/chat (HTTP ${response.status}). Réessaie dans un instant.`;
      }
      console.error('[2i-client] Erreur HTTP', response.status, code, message);
      onEvent({ type: 'error', code, message, quota });
      return;
    }

    if (!response.body) {
      window.clearTimeout(timeoutId);
      params.signal?.removeEventListener('abort', onExternalAbort);
      console.error('[2i-client] Flux SSE vide renvoyé par le serveur');
      onEvent({
        type: 'error',
        code: 'EMPTY_STREAM',
        message: 'Le serveur a renvoyé une réponse vide.',
      });
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let completed = false;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const block = buffer.slice(0, boundary).trim();
          buffer = buffer.slice(boundary + 2);
          if (block && !block.startsWith(':')) {
            const event = parseSseBlock(block);
            if (event) {
              if (event.type === 'error') {
                console.error('[2i-client] Erreur SSE serveur:', event.code, event.message);
              }
              if (event.type === 'done') completed = true;
              onEvent(event);
            }
          }
          boundary = buffer.indexOf('\n\n');
        }
      }

      if (buffer.trim() && !buffer.trim().startsWith(':')) {
        const event = parseSseBlock(buffer.trim());
        if (event) {
          if (event.type === 'done') completed = true;
          onEvent(event);
        }
      }

      if (!completed) {
        onEvent({ type: 'done' });
      }
    } catch (err) {
      if (timedOut) {
        console.error('[2i-client] Timeout pendant la lecture du flux SSE');
        onEvent({
          type: 'error',
          code: 'STREAM_TIMEOUT',
          message: 'La réponse a dépassé le délai maximal. Réessaie.',
        });
        return;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        onEvent({ type: 'done' });
        return;
      }
      console.error('[2i-client] Flux SSE interrompu:', err);
      onEvent({
        type: 'error',
        code: 'STREAM_INTERRUPTED',
        message: 'La réponse a été interrompue. Tu peux relancer ta question.',
      });
    } finally {
      window.clearTimeout(timeoutId);
      params.signal?.removeEventListener('abort', onExternalAbort);
      reader.releaseLock();
    }
  }
}

/**
 * Active AI provider instance.
 * Swap this single export later to connect a RAG / controlled knowledge base engine.
 */
export const aiProvider: AiProvider = new GeminiBackendProvider();
