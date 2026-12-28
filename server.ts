import 'dotenv/config';
import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  mapGeminiError,
  streamPedagogicalReply,
  type ChatRequestPayload,
  type IncomingAttachment,
} from './server/geminiService.ts';
import { getDomainName, getSubdomainName } from './server/knowledge/domains.ts';
import {
  getKnowledgeSystemStatus,
  runKnowledgeRetrieval,
} from './server/knowledge/responsePipeline.ts';
import { formatSourceAttribution } from './server/knowledge/searchEngine.ts';
import { isItemPublished } from './server/knowledge/searchIndex.ts';
import { knowledgeRepository } from './server/knowledge/storageAdapters.ts';
import { createLearningRouter } from './server/knowledge/learningRoutes.ts';
import { createExamRouter } from './server/exams/examRoutes.ts';
import { createClassRouter } from './server/classes/classRoutes.ts';
import { createCommunicationRouter } from './server/communication/communicationRoutes.ts';
import { createPersonalRouter } from './server/student/personalRoutes.ts';
import { createIntelligenceRouter } from './server/analytics/intelligenceRoutes.ts';
import { extractBearerToken, hashSessionToken } from './server/teacher/auth.ts';
import { getDocumentMaxSizeMb } from './server/teacher/documentVault.ts';
import { createTeacherRouter, verifyFirebaseBearerToken } from './server/teacher/routes.ts';
import { GUEST_DAILY_QUESTION_LIMIT, getUtcDateKey, teacherStore } from './server/teacher/store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const MAX_MESSAGE_CHARS = 12_000;
const MAX_ATTACHMENTS = 4;
const MAX_BASE64_LENGTH = 7_000_000; // ~5 MB binary

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'text/markdown',
]);

function validateAttachments(raw: unknown): IncomingAttachment[] {
  if (!Array.isArray(raw)) return [];
  if (raw.length > MAX_ATTACHMENTS) {
    throw new Error('TOO_MANY_ATTACHMENTS');
  }
  const result: IncomingAttachment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    const name = typeof candidate.name === 'string' ? candidate.name.slice(0, 120) : 'document';
    const mimeType = typeof candidate.mimeType === 'string' ? candidate.mimeType : '';
    const dataBase64 = typeof candidate.dataBase64 === 'string' ? candidate.dataBase64 : '';
    const textContent = typeof candidate.textContent === 'string' ? candidate.textContent : undefined;

    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      throw new Error('UNSUPPORTED_FILE_TYPE');
    }
    if (dataBase64.length > MAX_BASE64_LENGTH) {
      throw new Error('FILE_TOO_LARGE');
    }
    result.push({ name, mimeType, dataBase64, textContent });
  }
  return result;
}

function getGuestQuotaKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const firstIp =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : Array.isArray(forwarded)
        ? forwarded[0]?.trim()
        : '';
  const rawIp = firstIp || req.socket.remoteAddress || 'unknown';
  const normalized = rawIp.replace(/^::ffff:/, '').toLowerCase();
  return `ip_${crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 32)}`;
}

async function resolveOptionalAuthUser(
  req: Request,
): Promise<{ id: string; active: boolean } | null> {
  const token = extractBearerToken(req);
  if (!token) return null;
  const sessionUser = teacherStore.resolveUserByTokenHash(hashSessionToken(token));
  if (sessionUser) {
    return { id: sessionUser.id, active: sessionUser.active };
  }
  const fbUser = await verifyFirebaseBearerToken(token);
  if (fbUser && fbUser.active) {
    return { id: fbUser.uid, active: true };
  }
  return null;
}

async function startServer(): Promise<void> {
  const app = express();

  app.disable('x-powered-by');
  const allowedOriginEnv = process.env.ALLOWED_ORIGIN?.trim() || '';
  const allowedOrigins = allowedOriginEnv
    ? allowedOriginEnv.split(',').map((o) => o.trim()).filter(Boolean)
    : [];
  app.use((req: Request, res: Response, next) => {
    const reqOrigin = req.headers.origin;
    if (reqOrigin) {
      if (allowedOrigins.length === 0 || allowedOrigins.includes('*')) {
        res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      } else if (allowedOrigins.includes(reqOrigin)) {
        res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      }
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age', '86400');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const jsonLimitMb = Math.max(16, Math.ceil(getDocumentMaxSizeMb() * 1.45) + 2);
  app.use(express.json({ limit: `${jsonLimitMb}mb` }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: '2i-ai-student-api',
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  // Step 3: Teacher Portal API (server-verified authentication & RBAC)
  await teacherStore.ensureEnvAdminIfConfigured();
  app.use('/api', createTeacherRouter());
  // Step 5: Student Learning, Revision, Exercises, Quiz & History API
  app.use('/api', createLearningRouter());
  // Step 6: Personal & Official Exam System API
  app.use('/api', createExamRouter());
  // Step 7: Classes, Groups, Enrollments, Announcements & Pedagogical Analytics API
  app.use('/api', createClassRouter());
  // Step 8: Communication and Pedagogical Collaboration API
  app.use('/api', createCommunicationRouter());
  // Step 9: Personal Workspace API
  app.use('/api', createPersonalRouter());
  // Step 10: Academic Intelligence & Performance Analytics API
  app.use('/api', createIntelligenceRouter());

  // Read-only Pedagogical Brain status (transparent about provisional storage)
  app.get('/api/knowledge/status', async (_req: Request, res: Response) => {
    try {
      const status = await getKnowledgeSystemStatus();
      res.json(status);
    } catch {
      res.status(500).json({ message: 'Impossible de lire le statut de la bibliothèque.' });
    }
  });

  // Hierarchical domains & subdomains with published item counts (active domains only)
  app.get('/api/knowledge/domains', async (_req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const [allDomains, allItems] = await Promise.all([
        knowledgeRepository.listDomains(),
        knowledgeRepository.listItems(),
      ]);

      const activeDomains = allDomains.filter((d) => d.active !== false);
      const publishedItems = allItems.filter((i) => isItemPublished(i));

      const payload = activeDomains.map((domain) => {
        const domainItems = publishedItems.filter((i) => i.domainId === domain.id);
        return {
          ...domain,
          validatedCount: domainItems.length,
          testDataCount: domainItems.filter((i) => i.isTestData).length,
          subdomains: domain.subdomains.map((sub) => {
            const subItems = domainItems.filter((i) => i.subdomainId === sub.id);
            return {
              ...sub,
              validatedCount: subItems.length,
            };
          }),
        };
      });

      res.json({ domains: payload });
    } catch {
      res.status(500).json({ message: 'Impossible de charger les domaines.' });
    }
  });

  // Validated knowledge list for student consultation (Bibliothèque de cours)
  app.get('/api/knowledge/items', async (req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const domainId =
        typeof req.query.domainId === 'string' && req.query.domainId.trim()
          ? req.query.domainId.trim()
          : undefined;
      const subdomainId =
        typeof req.query.subdomainId === 'string' && req.query.subdomainId.trim()
          ? req.query.subdomainId.trim()
          : undefined;

      const [allDomains, allItems] = await Promise.all([
        knowledgeRepository.listDomains(),
        knowledgeRepository.listItems({
          domainId,
          subdomainId,
        }),
      ]);

      const activeDomains = allDomains.filter((d) => d.active !== false);
      const activeDomainIds = new Set(activeDomains.map((d) => d.id));

      // Only strictly published items in active domains are exposed in the public student library
      const items = allItems.filter(
        (item) => isItemPublished(item) && activeDomainIds.has(item.domainId),
      );

      res.json({
        items: items.map((item) => ({
          id: item.id,
          code: item.code,
          type: item.type,
          title: item.title,
          domainId: item.domainId,
          domainName: getDomainName(activeDomains, item.domainId),
          subdomainId: item.subdomainId,
          subdomainName: getSubdomainName(activeDomains, item.subdomainId),
          chapter: item.chapter,
          definition: item.definition,
          status: item.status,
          lifecycleStatus: item.lifecycleStatus ?? (isItemPublished(item) ? 'published' : 'draft'),
          indexingStatus: item.indexingStatus ?? 'not_indexed',
          moderatorName: item.moderatorName,
          publishedAt: item.publishedAt,
          sourceAttribution: formatSourceAttribution(item),
          version: item.version,
          isTestData: item.isTestData,
          updatedAt: item.updatedAt,
          formulaCount: item.formulas.length,
          exerciseCount: item.exercises.length,
          sourceReference: item.sources[0]?.reference ?? item.code,
        })),
      });
    } catch {
      res.status(500).json({ message: 'Impossible de charger les connaissances.' });
    }
  });

  // Single published knowledge item detail
  app.get('/api/knowledge/items/:id', async (req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const id = req.params.id;
      const [allDomains, item] = await Promise.all([
        knowledgeRepository.listDomains(),
        knowledgeRepository.getItemById(id),
      ]);

      const activeDomains = allDomains.filter((d) => d.active !== false);
      const isDomainActive = item ? activeDomains.some((d) => d.id === item.domainId) : false;

      if (!item || !isItemPublished(item) || !isDomainActive) {
        res.status(404).json({ message: 'Connaissance introuvable ou non publiée.' });
        return;
      }

      res.json({
        item: {
          ...item,
          lifecycleStatus: item.lifecycleStatus ?? 'published',
          sourceAttribution: formatSourceAttribution(item),
          domainName: getDomainName(activeDomains, item.domainId),
          subdomainName: getSubdomainName(activeDomains, item.subdomainId),
        },
      });
    } catch {
      res.status(500).json({ message: 'Impossible de lire cette fiche.' });
    }
  });

  // Search endpoint backed by the Pedagogical Brain retrieval engine
  app.post('/api/knowledge/search', async (req: Request, res: Response) => {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query) {
      res.status(400).json({ message: 'Requête de recherche vide.' });
      return;
    }

    try {
      const result = await runKnowledgeRetrieval(query);
      res.json({
        query: result.query,
        detectedDomainId: result.detectedDomainId,
        detectedDomainName: result.detectedDomainName,
        isOutOfDomain: result.isOutOfDomain,
        coverage: result.coverage,
        searchMode: result.searchMode,
        citations: result.citations,
        missingAspects: result.missingAspects,
      });
    } catch (err) {
      teacherStore.addTechnicalErrorLog({
        errorType: 'KNOWLEDGE_SEARCH_ERROR',
        endpoint: '/api/knowledge/search',
        httpStatus: 500,
        step: 'knowledge_retrieval',
        message: err instanceof Error ? err.message : String(err),
        actorType: 'system',
      });
      res.status(500).json({ message: 'Erreur lors de la recherche de connaissances.' });
    }
  });

  // Public endpoint: check current user/guest daily question quota (server-enforced)
  app.get('/api/chat/quota', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const user = await resolveOptionalAuthUser(req);
    if (user && user.active) {
      res.json({
        authenticated: true,
        unlimited: true,
        limit: null,
        used: 0,
        remaining: null,
        resetDate: getUtcDateKey(),
        blocked: false,
      });
      return;
    }
    const quota = teacherStore.getGuestQuota(getGuestQuotaKey(req));
    res.json({
      authenticated: false,
      unlimited: false,
      ...quota,
    });
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const message = typeof body.message === 'string' ? body.message : '';
    const rawHistory = Array.isArray(body.history) ? body.history : [];

    let attachments: IncomingAttachment[] = [];
    try {
      attachments = validateAttachments(body.attachments);
    } catch (validationErr) {
      const code = validationErr instanceof Error ? validationErr.message : 'INVALID_ATTACHMENT';
      const messages: Record<string, string> = {
        TOO_MANY_ATTACHMENTS: `Tu peux joindre au maximum ${MAX_ATTACHMENTS} fichiers par message.`,
        UNSUPPORTED_FILE_TYPE: 'Type de fichier non pris en charge (PDF, PNG, JPG, WebP, TXT, CSV ou MD).',
        FILE_TOO_LARGE: 'Un fichier dépasse la taille maximale autorisée (5 Mo).',
      };
      res.status(400).json({
        code,
        message: messages[code] ?? 'Pièce jointe invalide.',
      });
      return;
    }

    if (!message.trim() && attachments.length === 0) {
      res.status(400).json({
        code: 'EMPTY_MESSAGE',
        message: 'Écris une question ou joins un document avant d’envoyer.',
      });
      return;
    }

    if (message.length > MAX_MESSAGE_CHARS) {
      res.status(400).json({
        code: 'MESSAGE_TOO_LONG',
        message: 'Ton message est trop long. Essaie de le condenser ou de le scinder.',
      });
      return;
    }

    const history = rawHistory
      .filter(
        (h): h is { role: 'user' | 'assistant'; content: string } =>
          Boolean(h) &&
          typeof h === 'object' &&
          ((h as { role?: unknown }).role === 'user' ||
            (h as { role?: unknown }).role === 'assistant') &&
          typeof (h as { content?: unknown }).content === 'string',
      )
      .slice(-16)
      .map((h) => ({ role: h.role, content: h.content.slice(0, MAX_MESSAGE_CHARS) }));

    // Enforce daily guest quota strictly server-side BEFORE calling Gemini
    const authUser = await resolveOptionalAuthUser(req);
    const guestKey = !authUser || !authUser.active ? getGuestQuotaKey(req) : null;
    let guestQuotaEvent: Record<string, unknown> | null = null;
    if (guestKey) {
      const consumption = teacherStore.consumeGuestQuestion(guestKey);
      if (!consumption.allowed) {
        res.status(429).json({
          code: 'DAILY_LIMIT_REACHED',
          message: `Tu as atteint la limite de ${GUEST_DAILY_QUESTION_LIMIT} questions gratuites pour aujourd’hui. Crée un compte ou connecte-toi pour poser des questions illimitées et conserver ton historique.`,
          quota: {
            authenticated: false,
            unlimited: false,
            limit: consumption.limit,
            used: consumption.used,
            remaining: 0,
            resetDate: consumption.resetDate,
            blocked: true,
          },
        });
        return;
      }
      guestQuotaEvent = {
        type: 'quota',
        authenticated: false,
        unlimited: false,
        limit: consumption.limit,
        used: consumption.used,
        remaining: consumption.remaining,
        resetDate: consumption.resetDate,
        blocked: consumption.remaining <= 0,
      };
    }

    const payload: ChatRequestPayload = {
      message,
      history,
      attachments,
    };

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        console.log('[2i-api/chat] client disconnected before response ended');
        abortController.abort();
      }
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeSse = (data: Record<string, unknown>) => {
      if (!res.writableEnded && !res.destroyed) {
        res.write(`data: ${JSON.stringify(data)}\n\n`);
      }
    };

    if (guestQuotaEvent) {
      writeSse(guestQuotaEvent);
    }

    const keepaliveTimer = setInterval(() => {
      if (!res.writableEnded && !res.destroyed) {
        res.write(': keepalive\n\n');
      }
    }, 10_000);

    let timeoutTimer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutTimer = setTimeout(() => {
        abortController.abort();
        reject(new Error('UPSTREAM_TIMEOUT'));
      }, 35_000);
    });

    let answerDelivered = false;
    try {
      await Promise.race([
        streamPedagogicalReply(
          payload,
          (event) => {
            if (event.type === 'delta' && event.text && event.text.trim().length > 0) {
              answerDelivered = true;
            }
            writeSse(event);
          },
          abortController.signal,
        ),
        timeoutPromise,
      ]);
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    } catch (error) {
      const mapped = mapGeminiError(error);
      let restoredQuota: Record<string, unknown> | undefined;
      if (guestKey && !answerDelivered) {
        const refunded = teacherStore.refundGuestQuestion(guestKey);
        restoredQuota = {
          authenticated: false,
          unlimited: false,
          ...refunded,
        };
      }
      teacherStore.addTechnicalErrorLog({
        errorType: mapped.code,
        endpoint: '/api/chat',
        httpStatus: mapped.status,
        step: mapped.step,
        message: error instanceof Error ? error.message : String(error),
        actorType: guestKey ? 'guest' : 'authenticated',
      });
      console.error('[2i-api/chat] error', {
        code: mapped.code,
        status: mapped.status,
        step: mapped.step,
        quotaRefunded: Boolean(restoredQuota),
      });
      writeSse({
        type: 'error',
        code: mapped.code,
        step: mapped.step,
        httpStatus: mapped.status,
        message: mapped.message,
        ...(restoredQuota ? { quota: restoredQuota } : {}),
      });
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    } finally {
      clearInterval(keepaliveTimer);
      if (timeoutTimer) clearTimeout(timeoutTimer);
    }
  });

  // Ensure unmatched /api/* endpoints always return JSON 404 instead of SPA index.html
  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({
      code: 'API_ROUTE_NOT_FOUND',
      message: `Route API introuvable : ${req.method} ${req.originalUrl}`,
    });
  });

  // Global Express JSON error handler (prevents HTML 500/413 error pages on API routes)
  app.use((err: unknown, req: Request, res: Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const errObj = err as { type?: string; status?: number; statusCode?: number; message?: string };
    const status =
      errObj?.type === 'entity.too.large'
        ? 413
        : errObj?.type === 'entity.parse.failed'
          ? 400
          : typeof errObj?.status === 'number'
            ? errObj.status
            : typeof errObj?.statusCode === 'number'
              ? errObj.statusCode
              : 500;
    const code =
      errObj?.type === 'entity.too.large'
        ? 'PAYLOAD_TOO_LARGE'
        : errObj?.type === 'entity.parse.failed'
          ? 'INVALID_JSON'
          : 'SERVER_MIDDLEWARE_ERROR';
    teacherStore.addTechnicalErrorLog({
      errorType: code,
      endpoint: req.originalUrl || req.url,
      httpStatus: status,
      step: 'express_middleware',
      message: err instanceof Error ? err.message : String(err),
      actorType: 'system',
    });
    res.status(status).json({
      code,
      message:
        status === 413
          ? 'La requête dépasse la taille maximale autorisée par le serveur.'
          : status === 400
            ? 'Corps de requête JSON invalide.'
            : 'Une erreur serveur interne est survenue.',
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`2i AI Student server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start 2i AI Student server:', err);
  process.exit(1);
});
