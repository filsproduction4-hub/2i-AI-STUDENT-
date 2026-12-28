/**
 * Cloudflare Worker adapter for 2i AI Student (/api/chat).
 * Ready for future deployment alongside Cloudflare Pages.
 *
 * Secret to configure with Wrangler (never commit keys):
 *   npx wrangler secret put GEMINI_API_KEY
 */

import { DEFAULT_GEMINI_MODEL, SYSTEM_INSTRUCTION_2I } from '../server/systemPrompt';

export interface Env {
  GEMINI_API_KEY: string;
  GEMINI_MODEL?: string;
  ALLOWED_ORIGIN?: string;
}

interface IncomingAttachment {
  name: string;
  mimeType: string;
  dataBase64: string;
  textContent?: string;
}

interface IncomingPayload {
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments?: IncomingAttachment[];
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = env.ALLOWED_ORIGIN || '*';
    const headers = corsHeaders(origin);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === '/api/health' && request.method === 'GET') {
      return Response.json(
        {
          ok: true,
          service: '2i-ai-student-worker',
          aiConfigured: Boolean(env.GEMINI_API_KEY),
        },
        { headers },
      );
    }

    if (url.pathname !== '/api/chat' || request.method !== 'POST') {
      return Response.json({ message: 'Route introuvable.' }, { status: 404, headers });
    }

    if (!env.GEMINI_API_KEY) {
      return Response.json(
        {
          code: 'MISSING_API_KEY',
          message: 'GEMINI_API_KEY manquante dans les secrets Cloudflare Workers.',
        },
        { status: 503, headers },
      );
    }

    let payload: IncomingPayload;
    try {
      payload = (await request.json()) as IncomingPayload;
    } catch {
      return Response.json(
        { code: 'INVALID_JSON', message: 'Corps de requête invalide.' },
        { status: 400, headers },
      );
    }

    const inputSteps: Array<Record<string, unknown>> = [];
    for (const item of (payload.history ?? []).slice(-16)) {
      if (!item.content?.trim()) continue;
      inputSteps.push({
        type: item.role === 'user' ? 'user_input' : 'model_output',
        content: [{ type: 'text', text: item.content }],
      });
    }

    const userBlocks: Array<Record<string, unknown>> = [];
    for (const att of payload.attachments ?? []) {
      if (att.mimeType.startsWith('image/') && att.dataBase64) {
        userBlocks.push({ type: 'image', mime_type: att.mimeType, data: att.dataBase64 });
      } else if (att.mimeType === 'application/pdf' && att.dataBase64) {
        userBlocks.push({ type: 'document', mime_type: 'application/pdf', data: att.dataBase64 });
      } else if (att.textContent) {
        userBlocks.push({
          type: 'text',
          text: `[Fichier joint : ${att.name}]\n${att.textContent.slice(0, 30000)}`,
        });
      }
    }
    if (payload.message?.trim()) {
      userBlocks.push({ type: 'text', text: payload.message.trim() });
    }
    inputSteps.push({ type: 'user_input', content: userBlocks });

    const upstream = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/interactions?alt=sse',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
          model: env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
          input: inputSteps,
          system_instruction: SYSTEM_INSTRUCTION_2I,
          generation_config: { thinking_level: 'low' },
          stream: true,
          store: false,
        }),
      },
    );

    if (!upstream.ok || !upstream.body) {
      return Response.json(
        {
          code: 'UPSTREAM_ERROR',
          message: 'Erreur du service IA distant. Vérifie ta configuration Cloudflare.',
        },
        { status: upstream.status || 502, headers },
      );
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        ...headers,
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
      },
    });
  },
};
