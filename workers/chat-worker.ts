/**
 * Cloudflare Worker adapter for 2i AI Student.
 * Supports:
 * - Direct /api/health and /api/chat (SSE) using GEMINI_API_KEY
 * - Full CORS preflight (GET, POST, PUT, PATCH, DELETE, OPTIONS + Authorization)
 * - Transparent proxy of /api/auth/*, /api/student/*, /api/teacher/*, /api/admin/*,
 *   /api/knowledge/*, /api/learn/*, /api/exams/*, etc. to env.BACKEND_API_URL when configured.
 *
 * Secret to configure with Wrangler (never commit keys):
 *   npx wrangler secret put GEMINI_API_KEY
 */

import { DEFAULT_GEMINI_MODEL, SYSTEM_INSTRUCTION_2I } from '../server/systemPrompt';

export interface Env {
  GEMINI_API_KEY: string;
  GEMINI_MODEL?: string;
  ALLOWED_ORIGIN?: string;
  /** Optional origin of the Node/Express API server to proxy all non-chat /api/* routes */
  BACKEND_API_URL?: string;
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

function resolveAllowedOrigin(request: Request, env: Env): string {
  const configured = env.ALLOWED_ORIGIN?.trim();
  if (!configured || configured === '*') return '*';
  const reqOrigin = request.headers.get('Origin') || '';
  const allowedList = configured.split(',').map((o) => o.trim()).filter(Boolean);
  if (reqOrigin && allowedList.includes(reqOrigin)) return reqOrigin;
  return allowedList[0] || '*';
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function appendCors(response: Response, headers: Record<string, string>): Response {
  const nextHeaders = new Headers(response.headers);
  for (const [k, v] of Object.entries(headers)) {
    nextHeaders.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: nextHeaders,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = resolveAllowedOrigin(request, env);
    const headers = corsHeaders(origin);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === '/api/health') {
      if (request.method !== 'GET') {
        return Response.json(
          { message: 'Méthode non autorisée. Utilise GET sur /api/health.' },
          { status: 405, headers: { ...headers, Allow: 'GET, OPTIONS' } },
        );
      }
      return Response.json(
        {
          ok: true,
          service: '2i-ai-student-worker',
          aiConfigured: Boolean(env.GEMINI_API_KEY),
          backendProxyConfigured: Boolean(env.BACKEND_API_URL?.trim()),
        },
        { headers },
      );
    }

    // If a Node/Express backend origin is configured, proxy all API routes seamlessly
    const backendOrigin = env.BACKEND_API_URL?.trim().replace(/\/+$/, '');
    if (backendOrigin && url.pathname.startsWith('/api/') && url.pathname !== '/api/chat') {
      const targetUrl = `${backendOrigin}${url.pathname}${url.search}`;
      const proxyHeaders = new Headers();
      const contentType = request.headers.get('Content-Type');
      const authHeader = request.headers.get('Authorization');
      const xff = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For');
      if (contentType) proxyHeaders.set('Content-Type', contentType);
      if (authHeader) proxyHeaders.set('Authorization', authHeader);
      if (xff) proxyHeaders.set('X-Forwarded-For', xff);

      const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
      const upstream = await fetch(targetUrl, {
        method: request.method,
        headers: proxyHeaders,
        body: hasBody ? await request.arrayBuffer() : undefined,
      });
      return appendCors(upstream, headers);
    }

    if (url.pathname.startsWith('/api/') && url.pathname !== '/api/chat') {
      return Response.json(
        {
          code: 'BACKEND_NOT_CONFIGURED',
          message:
            'Cette route API nécessite un serveur backend (configure BACKEND_API_URL sur le Worker Cloudflare) ou utilise Firebase Authentication.',
        },
        { status: 501, headers },
      );
    }

    if (url.pathname !== '/api/chat') {
      return Response.json({ message: 'Route introuvable.' }, { status: 404, headers });
    }

    if (request.method !== 'POST') {
      return Response.json(
        { message: 'Méthode non autorisée. Utilise POST sur /api/chat.' },
        { status: 405, headers: { ...headers, Allow: 'POST, OPTIONS' } },
      );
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
