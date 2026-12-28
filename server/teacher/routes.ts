import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDomainName, getSubdomainName } from '../knowledge/domains.ts';
import { runKnowledgeRetrieval } from '../knowledge/responsePipeline.ts';
import type {
  KnowledgeExample,
  KnowledgeExercise,
  KnowledgeFormula,
  KnowledgeSource,
  KnowledgeType,
  KnowledgeVariable,
} from '../knowledge/types.ts';
import {
  createAuthMiddleware,
  hashSessionToken,
  isAuthorizedAdmin,
  type AuthenticatedRequest,
} from './auth.ts';
import {
  analyzePageUnitBatch,
  extractDocumentPages,
} from './documentExtractor.ts';
import {
  computeSha256,
  getDocumentMaxBase64Length,
  getDocumentMaxSizeBytes,
  getDocumentMaxSizeMb,
  getDocumentVaultNotice,
  getMimeTypeForFileType,
  readDocumentFromVault,
  readDocumentPagesSidecar,
  sanitizeOriginalFilename,
  saveDocumentPagesSidecar,
  saveDocumentToVault,
  validateFileSignature,
} from './documentVault.ts';
import { teacherStore } from './store.ts';
import type {
  DocumentCategory,
  DocumentFileType,
  ExtendedKnowledgeItem,
  LearningRequestStatus,
  ProposedConcept,
  StoredConversation,
  StoredConversationMessage,
  UserRole,
} from './types.ts';

const __routesFilename = fileURLToPath(import.meta.url);
const __routesDirname = path.dirname(__routesFilename);

function getFirebaseProjectId(): string | null {
  try {
    const candidates = [
      path.resolve(__routesDirname, '..', '..', 'firebase-applet-config.json'),
      path.resolve(__routesDirname, 'firebase-applet-config.json'),
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
    ];
    const configPath = candidates.find((candidate) => fs.existsSync(candidate));
    if (!configPath) return process.env.FIREBASE_PROJECT_ID?.trim() || null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    return raw.projectId?.trim() || process.env.FIREBASE_PROJECT_ID?.trim() || null;
  } catch {
    return process.env.FIREBASE_PROJECT_ID?.trim() || null;
  }
}

function getFirebaseAuthAdmin() {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    throw new Error('FIREBASE_NOT_CONFIGURED');
  }
  const app = getApps().length > 0 ? getApps()[0] : initializeApp({ projectId });
  return getAuth(app);
}

export async function verifyFirebaseBearerToken(idToken: string): Promise<{
  uid: string;
  email: string;
  fullName: string;
  active: boolean;
} | null> {
  if (!idToken || idToken.split('.').length !== 3) return null;
  try {
    const decoded = await getFirebaseAuthAdmin().verifyIdToken(idToken);
    const email = (decoded.email ?? '').trim().toLowerCase();
    if (!email) return null;
    const signInProvider = decoded.firebase?.sign_in_provider;
    if (signInProvider === 'google.com' && !decoded.email_verified) return null;
    const fullName =
      (typeof decoded.name === 'string' && decoded.name.trim()) ||
      email.split('@')[0] ||
      'Étudiant';
    const existing = teacherStore.findOrCreateFirebaseUser({
      email,
      fullName,
      uid: decoded.uid,
    });
    return {
      uid: existing.user.id,
      email: existing.user.email,
      fullName: existing.user.fullName,
      active: existing.user.active,
    };
  } catch {
    return null;
  }
}

function sanitizeStoredConversations(raw: unknown): StoredConversation[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === 'object')
    .slice(0, 60)
    .map((c) => {
      const id = typeof c.id === 'string' && c.id.trim() ? c.id.trim().slice(0, 120) : '';
      const title =
        typeof c.title === 'string' && c.title.trim() ? c.title.trim().slice(0, 200) : 'Nouvelle conversation';
      const createdAt = typeof c.createdAt === 'number' && Number.isFinite(c.createdAt) ? c.createdAt : Date.now();
      const updatedAt = typeof c.updatedAt === 'number' && Number.isFinite(c.updatedAt) ? c.updatedAt : createdAt;
      const rawMsgs = Array.isArray(c.messages) ? c.messages : [];
      const messages: StoredConversationMessage[] = rawMsgs
        .filter((m): m is Record<string, unknown> => Boolean(m) && typeof m === 'object')
        .slice(-150)
        .map((m) => ({
          id: typeof m.id === 'string' && m.id.trim() ? m.id.trim().slice(0, 120) : `m-${Date.now()}`,
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: typeof m.content === 'string' ? m.content.slice(0, 24_000) : '',
          createdAt: typeof m.createdAt === 'number' && Number.isFinite(m.createdAt) ? m.createdAt : Date.now(),
          attachments: Array.isArray(m.attachments)
            ? m.attachments
                .filter((a): a is Record<string, unknown> => Boolean(a) && typeof a === 'object')
                .slice(0, 4)
                .map((a) => ({
                  id: typeof a.id === 'string' ? a.id.slice(0, 100) : 'att',
                  name: typeof a.name === 'string' ? a.name.slice(0, 160) : 'fichier',
                  mimeType: typeof a.mimeType === 'string' ? a.mimeType.slice(0, 100) : 'application/octet-stream',
                  size: typeof a.size === 'number' && Number.isFinite(a.size) ? Math.max(0, a.size) : 0,
                }))
            : undefined,
          coverage: typeof m.coverage === 'string' ? m.coverage.slice(0, 40) : undefined,
          detectedDomain: typeof m.detectedDomain === 'string' ? m.detectedDomain.slice(0, 120) : null,
          searchMode: typeof m.searchMode === 'string' ? m.searchMode.slice(0, 60) : undefined,
          citations: Array.isArray(m.citations) ? m.citations.slice(0, 20) : undefined,
          missingAspects: Array.isArray(m.missingAspects)
            ? m.missingAspects.filter((s): s is string => typeof s === 'string').slice(0, 15)
            : undefined,
          usedAttachmentAnalysis: m.usedAttachmentAnalysis === true ? true : undefined,
          error: typeof m.error === 'string' ? m.error.slice(0, 500) : undefined,
          isError: m.isError === true ? true : undefined,
        }));
      return { id, title, createdAt, updatedAt, messages };
    })
    .filter((c) => c.id.length > 0 && c.messages.length > 0);
}

const ALLOWED_KNOWLEDGE_TYPES = new Set<KnowledgeType>([
  'concept',
  'methode',
  'formule',
  'reglementation',
  'cas_pratique',
]);
const ALLOWED_LEARNING_STATUSES = new Set<LearningRequestStatus>([
  'ouverte',
  'en_cours',
  'traitee',
  'ignoree',
]);
const ALLOWED_DOC_TYPES = new Set<DocumentFileType>([
  'pdf',
  'docx',
  'pptx',
  'txt',
  'xlsx',
]);
const ALLOWED_DOC_CATEGORIES = new Set<DocumentCategory>([
  'imported',
  'analyzing',
  'pending_review',
  'processed',
  'archived',
  'error',
]);
const ALLOWED_SOURCE_KINDS = new Set<KnowledgeSource['kind']>([
  'manuel',
  'cours',
  'reglementation',
  'note_pedagogique',
  'test_fictif',
]);

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function asStringArray(value: unknown, maxItems = 30, maxLen = 600): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function sanitizeFormulas(value: unknown): KnowledgeFormula[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object')
    .slice(0, 15)
    .map((v) => ({
      label: typeof v.label === 'string' ? v.label.trim().slice(0, 200) : '',
      latex: typeof v.latex === 'string' ? v.latex.trim().slice(0, 800) : '',
      notes: typeof v.notes === 'string' && v.notes.trim() ? v.notes.trim().slice(0, 600) : undefined,
    }))
    .filter((f) => f.label && f.latex);
}

function sanitizeVariables(value: unknown): KnowledgeVariable[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object')
    .slice(0, 30)
    .map((v) => ({
      symbol: typeof v.symbol === 'string' ? v.symbol.trim().slice(0, 60) : '',
      meaning: typeof v.meaning === 'string' ? v.meaning.trim().slice(0, 400) : '',
      unit: typeof v.unit === 'string' && v.unit.trim() ? v.unit.trim().slice(0, 60) : undefined,
    }))
    .filter((x) => x.symbol && x.meaning);
}

function sanitizeExamples(value: unknown): KnowledgeExample[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object')
    .slice(0, 15)
    .map((v, idx) => ({
      title:
        typeof v.title === 'string' && v.title.trim()
          ? v.title.trim().slice(0, 200)
          : `Exemple ${idx + 1}`,
      scenario: typeof v.scenario === 'string' ? v.scenario.trim().slice(0, 1500) : '',
      solution: typeof v.solution === 'string' ? v.solution.trim().slice(0, 2000) : '',
    }))
    .filter((e) => e.scenario || e.solution);
}

function sanitizeExercises(value: unknown): KnowledgeExercise[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object')
    .slice(0, 15)
    .map((v, idx) => ({
      id: typeof v.id === 'string' && v.id.trim() ? v.id.trim().slice(0, 40) : `ex-${idx + 1}`,
      statement: typeof v.statement === 'string' ? v.statement.trim().slice(0, 1500) : '',
      solution: typeof v.solution === 'string' ? v.solution.trim().slice(0, 2500) : '',
    }))
    .filter((e) => e.statement);
}

function sanitizeSources(value: unknown): KnowledgeSource[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object')
    .slice(0, 15)
    .map((v, idx) => {
      const rawKind = typeof v.kind === 'string' ? v.kind : 'cours';
      const kind: KnowledgeSource['kind'] = ALLOWED_SOURCE_KINDS.has(
        rawKind as KnowledgeSource['kind'],
      )
        ? (rawKind as KnowledgeSource['kind'])
        : 'cours';
      return {
        id: typeof v.id === 'string' && v.id.trim() ? v.id.trim().slice(0, 40) : `src-${idx + 1}`,
        title: typeof v.title === 'string' ? v.title.trim().slice(0, 200) : '',
        reference: typeof v.reference === 'string' ? v.reference.trim().slice(0, 300) : '',
        kind,
        url: typeof v.url === 'string' && v.url.trim() ? v.url.trim().slice(0, 500) : undefined,
      };
    })
    .filter((s) => s.title && s.reference);
}

function sanitizeKnowledgeBody(body: Record<string, unknown>) {
  const rawType = typeof body.type === 'string' ? body.type : 'concept';
  const type: KnowledgeType = ALLOWED_KNOWLEDGE_TYPES.has(rawType as KnowledgeType)
    ? (rawType as KnowledgeType)
    : 'concept';

  const exercises = sanitizeExercises(body.exercises);
  const explicitCorrections = asStringArray(body.corrections, 15, 2500);
  const corrections =
    explicitCorrections.length > 0
      ? explicitCorrections
      : exercises.map((e) => e.solution).filter(Boolean);

  return {
    type,
    title: typeof body.title === 'string' ? body.title.trim().slice(0, 240) : '',
    domainId: typeof body.domainId === 'string' ? body.domainId.trim().slice(0, 80) : '',
    subdomainId: typeof body.subdomainId === 'string' ? body.subdomainId.trim().slice(0, 100) : '',
    chapter: typeof body.chapter === 'string' ? body.chapter.trim().slice(0, 200) : '',
    definition: typeof body.definition === 'string' ? body.definition.trim().slice(0, 2000) : '',
    detailedExplanation:
      typeof body.detailedExplanation === 'string'
        ? body.detailedExplanation.trim().slice(0, 12000)
        : '',
    importance:
      typeof body.importance === 'string' ? body.importance.trim().slice(0, 2000) : undefined,
    formulas: sanitizeFormulas(body.formulas),
    variables: sanitizeVariables(body.variables),
    practicalExamples: sanitizeExamples(body.practicalExamples),
    applications: asStringArray(body.applications, 15, 800),
    advantages: asStringArray(body.advantages, 15, 500),
    disadvantages: asStringArray(body.disadvantages, 15, 500),
    exercises,
    corrections,
    sources: sanitizeSources(body.sources),
    synonyms: asStringArray(body.synonyms, 25, 120),
    technicalTerms: asStringArray(body.technicalTerms, 25, 120),
    relatedKnowledgeIds: asStringArray(body.relatedKnowledgeIds, 15, 80),
  };
}

function decorateKnowledgeItem(
  item: ExtendedKnowledgeItem,
  domains: Awaited<ReturnType<typeof teacherStore.listDomains>>,
) {
  return {
    ...item,
    domainName: getDomainName(domains, item.domainId),
    subdomainName: getSubdomainName(domains, item.subdomainId),
  };
}

export function createTeacherRouter() {
  const router = express.Router();
  const { requireAuth, requireAdmin, requireTeacherOrAdmin } = createAuthMiddleware((tokenHash) =>
    teacherStore.resolveUserByTokenHash(tokenHash),
  );

  // Enforce strict role separation: student accounts cannot access teacher routes
  router.use('/teacher', requireAuth, requireTeacherOrAdmin);

  // =========================================================================
  // AUTHENTICATION (public status / bootstrap / login; protected logout / me)
  // =========================================================================

  router.get('/auth/status', async (_req, res: Response) => {
    await teacherStore.ensureEnvAdminIfConfigured();
    const hasAdmin = teacherStore.hasAnyAdmin();
    const envAdminConfigured = teacherStore.isEnvAdminConfigured();
    res.json({
      hasAdmin,
      envAdminConfigured,
      bootstrapAllowed: !hasAdmin && !envAdminConfigured,
      storageNotice:
        'Stockage serveur local provisoire (server/data/2i-store.json). Cloudflare D1 et R2 ne sont pas encore connectés.',
    });
  });

  router.post('/auth/bootstrap-admin', async (req, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const email = typeof body.email === 'string' ? body.email.trim() : '';
      const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!isValidEmail(email)) {
        res.status(400).json({ message: 'Adresse e-mail administrateur invalide.' });
        return;
      }
      if (!fullName || fullName.length < 2) {
        res.status(400).json({ message: 'Indique le nom complet de l’administrateur.' });
        return;
      }
      if (password.length < 8) {
        res
          .status(400)
          .json({ message: 'Le mot de passe doit contenir au moins 8 caractères.' });
        return;
      }

      const result = await teacherStore.bootstrapAdmin(email, fullName, password);
      res.status(201).json(result);
    } catch (err) {
      if (err instanceof Error && err.message === 'ADMIN_EMAIL_FORBIDDEN') {
        res.status(403).json({
          code: 'ADMIN_EMAIL_FORBIDDEN',
          message: 'Cette adresse e-mail n’est pas autorisée à créer le compte administrateur principal.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'BOOTSTRAP_LOCKED') {
        res.status(409).json({
          code: 'BOOTSTRAP_LOCKED',
          message:
            'Un administrateur principal existe déjà ou est configuré côté serveur.',
        });
        return;
      }
      console.error('[2i-auth] bootstrap error:', err);
      res.status(500).json({ message: 'Erreur lors de la création de l’administrateur.' });
    }
  });

  router.post('/auth/login', async (req, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const email = typeof body.email === 'string' ? body.email.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!email || !password) {
        res.status(400).json({ message: 'E-mail et mot de passe requis.' });
        return;
      }

      const result = await teacherStore.login(email, password);
      if (!result) {
        res.status(401).json({
          code: 'INVALID_CREDENTIALS',
          message: 'Identifiants incorrects ou compte désactivé.',
        });
        return;
      }
      res.json(result);
    } catch (err) {
      console.error('[2i-auth] login error:', err);
      res.status(500).json({ message: 'Erreur lors de la connexion.' });
    }
  });

  router.post('/auth/register-student', async (req, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const email = typeof body.email === 'string' ? body.email.trim() : '';
      const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 120) : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!isValidEmail(email)) {
        res.status(400).json({ message: 'Adresse e-mail invalide.' });
        return;
      }
      if (!fullName || fullName.length < 2) {
        res.status(400).json({ message: 'Indique ton nom complet (au moins 2 caractères).' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({
          message: 'Le mot de passe doit contenir au moins 8 caractères.',
        });
        return;
      }

      const result = await teacherStore.registerStudent({ email, fullName, password });
      res.status(201).json(result);
    } catch (err) {
      if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
        res.status(409).json({
          code: 'EMAIL_EXISTS',
          message: 'Un compte existe déjà avec cette adresse e-mail.',
        });
        return;
      }
      console.error('[2i-auth] register-student error:', err);
      res.status(500).json({ message: 'Erreur lors de la création du compte étudiant.' });
    }
  });

  router.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.sessionToken) {
      teacherStore.revokeSession(hashSessionToken(req.sessionToken));
    }
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  // Firebase Auth login (Google + Email/Password): verifies cryptographic ID token
  router.post('/auth/firebase-login', async (req, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
      if (!idToken) {
        res.status(400).json({ message: 'Jeton d’authentification Firebase manquant.' });
        return;
      }

      const authAdmin = getFirebaseAuthAdmin();
      const decoded = await authAdmin.verifyIdToken(idToken);
      const email = decoded.email?.trim().toLowerCase() ?? '';
      const signInProvider = decoded.firebase?.sign_in_provider ?? '';
      if (!email) {
        res.status(403).json({
          code: 'EMAIL_MISSING',
          message: 'Ce compte ne fournit pas d’adresse e-mail valide.',
        });
        return;
      }
      // Require verified email for Google OAuth and ALWAYS require verified email before granting admin privileges
      if (signInProvider === 'google.com' && !decoded.email_verified) {
        res.status(403).json({
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Adresse e-mail Google non vérifiée.',
        });
        return;
      }
      if (!decoded.email_verified && email === 'tanetyf@gmail.com') {
        res.status(403).json({
          code: 'ADMIN_EMAIL_NOT_VERIFIED',
          message: 'Vérifie d’abord l’adresse e-mail administrateur avant de te connecter via Firebase.',
        });
        return;
      }

      const fullName =
        (typeof decoded.name === 'string' && decoded.name.trim()) ||
        (typeof body.displayName === 'string' && body.displayName.trim()) ||
        email.split('@')[0];

      const result = teacherStore.findOrCreateFirebaseUser({
        email,
        fullName,
        uid: decoded.uid,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof Error && err.message === 'ACCOUNT_DISABLED') {
        res.status(403).json({
          code: 'ACCOUNT_DISABLED',
          message: 'Ce compte est désactivé. Contacte l’administrateur.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'FIREBASE_NOT_CONFIGURED') {
        res.status(503).json({
          code: 'FIREBASE_NOT_CONFIGURED',
          message: 'L’authentification Firebase n’est pas encore configurée sur ce serveur.',
        });
        return;
      }
      console.error('[2i-auth] firebase-login verify error:', err);
      res.status(401).json({
        code: 'INVALID_FIREBASE_TOKEN',
        message: 'Jeton Firebase invalide ou expiré. Réessaie la connexion.',
      });
    }
  });

  router.post('/auth/password-reset', (_req, res: Response) => {
    // Non-enumerating safe response: password resets are sent directly by Firebase Auth
    res.json({
      ok: true,
      message:
        'Si un compte Firebase est associé à cette adresse e-mail, un lien de réinitialisation sera envoyé.',
    });
  });

  // =========================================================================
  // SAVED CONVERSATIONS (authenticated user only, cross-device persistence)
  // =========================================================================

  router.get('/student/conversations', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const conversations = teacherStore.getUserConversations(req.user!.id);
    res.json({ conversations });
  });

  router.put('/student/conversations', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const sanitized = sanitizeStoredConversations(body.conversations);
    const merged = teacherStore.saveUserConversations(req.user!.id, sanitized);
    res.json({ conversations: merged });
  });

  router.delete(
    '/student/conversations/:id',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const convId = req.params.id?.trim() ?? '';
      if (!convId) {
        res.status(400).json({ message: 'Identifiant de conversation invalide.' });
        return;
      }
      const deleted = teacherStore.deleteUserConversation(req.user!.id, convId);
      if (!deleted) {
        res.status(404).json({ message: 'Conversation introuvable.' });
        return;
      }
      res.json({ ok: true });
    },
  );

  // =========================================================================
  // TEACHER DASHBOARD & DOMAINS (authenticated)
  // =========================================================================

  router.get('/teacher/dashboard', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.json(teacherStore.getDashboardStats());
  });

  router.get('/teacher/domains', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const includeInactive =
      req.query.includeInactive === 'true' && isAuthorizedAdmin(req.user);
    const domains = await teacherStore.listDomains({ includeInactive });
    res.json({ domains });
  });

  // =========================================================================
  // KNOWLEDGE CRUD & VALIDATION WORKFLOW (authenticated; validation admin-only)
  // =========================================================================

  router.get('/teacher/knowledge', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const domains = await teacherStore.listDomains();
    const allItems = teacherStore.listAllExtendedKnowledge();
    const visible =
      isAuthorizedAdmin(user)
        ? allItems
        : allItems.filter((item) => item.authorId === user.id || item.status === 'valide');

    res.json({
      items: visible.map((item) => decorateKnowledgeItem(item, domains)),
    });
  });

  router.get(
    '/teacher/knowledge/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const item = teacherStore.getExtendedKnowledgeById(req.params.id);
      if (!item) {
        res.status(404).json({ message: 'Connaissance introuvable.' });
        return;
      }
      if (
        !isAuthorizedAdmin(user) &&
        item.authorId !== user.id &&
        item.status !== 'valide'
      ) {
        res.status(403).json({
          code: 'FORBIDDEN_NOT_OWNER',
          message: 'Tu ne peux pas consulter le brouillon d’un autre enseignant.',
        });
        return;
      }
      const domains = await teacherStore.listDomains();
      res.json({ item: decorateKnowledgeItem(item, domains) });
    },
  );

  router.post('/teacher/knowledge', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const clean = sanitizeKnowledgeBody(body);

    if (!clean.title || !clean.domainId || !clean.definition) {
      res.status(400).json({
        message: 'Le titre, le domaine principal et la définition sont obligatoires.',
      });
      return;
    }

    const domains = await teacherStore.listDomains();
    const domain = domains.find((d) => d.id === clean.domainId);
    if (!domain) {
      res.status(400).json({ message: 'Domaine principal invalide.' });
      return;
    }
    if (
      clean.subdomainId &&
      !domain.subdomains.some((s) => s.id === clean.subdomainId)
    ) {
      clean.subdomainId = domain.subdomains[0]?.id ?? '';
    }
    if (!clean.subdomainId && domain.subdomains.length > 0) {
      clean.subdomainId = domain.subdomains[0].id;
    }

    const submitImmediately = body.submitImmediately === true;
    const learningRequestId =
      typeof body.learningRequestId === 'string' && body.learningRequestId.trim()
        ? body.learningRequestId.trim()
        : undefined;
    const sourceDocId =
      typeof body.sourceDocId === 'string' && body.sourceDocId.trim()
        ? body.sourceDocId.trim()
        : undefined;
    const sourceConceptId =
      typeof body.sourceConceptId === 'string' && body.sourceConceptId.trim()
        ? body.sourceConceptId.trim()
        : undefined;

    const created = teacherStore.createKnowledge(user, {
      ...clean,
      submitImmediately,
      learningRequestId,
    });

    if (sourceDocId && sourceConceptId) {
      teacherStore.markConceptConverted(sourceDocId, sourceConceptId, created.id);
    }

    res.status(201).json({ item: decorateKnowledgeItem(created, domains) });
  });

  router.put(
    '/teacher/knowledge/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const clean = sanitizeKnowledgeBody(body);

      const patch: Partial<ExtendedKnowledgeItem> & { submitImmediately?: boolean } = {};
      if (typeof body.title === 'string' && clean.title) patch.title = clean.title;
      if (typeof body.type === 'string') patch.type = clean.type;
      if (typeof body.domainId === 'string' && clean.domainId) patch.domainId = clean.domainId;
      if (typeof body.subdomainId === 'string') patch.subdomainId = clean.subdomainId;
      if (typeof body.chapter === 'string') patch.chapter = clean.chapter;
      if (typeof body.definition === 'string' && clean.definition) {
        patch.definition = clean.definition;
      }
      if (typeof body.detailedExplanation === 'string') {
        patch.detailedExplanation = clean.detailedExplanation;
      }
      if (typeof body.importance === 'string') patch.importance = clean.importance;
      if (body.formulas !== undefined) patch.formulas = clean.formulas;
      if (body.variables !== undefined) patch.variables = clean.variables;
      if (body.practicalExamples !== undefined) patch.practicalExamples = clean.practicalExamples;
      if (body.applications !== undefined) patch.applications = clean.applications;
      if (body.advantages !== undefined) patch.advantages = clean.advantages;
      if (body.disadvantages !== undefined) patch.disadvantages = clean.disadvantages;
      if (body.exercises !== undefined) patch.exercises = clean.exercises;
      if (body.corrections !== undefined) patch.corrections = clean.corrections;
      if (body.sources !== undefined) patch.sources = clean.sources;
      if (body.synonyms !== undefined) patch.synonyms = clean.synonyms;
      if (body.technicalTerms !== undefined) patch.technicalTerms = clean.technicalTerms;
      patch.submitImmediately = body.submitImmediately === true;

      try {
        const result = teacherStore.updateKnowledge(user, req.params.id, patch);
        const domains = await teacherStore.listDomains();
        res.json({
          item: decorateKnowledgeItem(result.item, domains),
          createdNewVersion: result.createdNewVersion,
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'NOT_FOUND') {
          res.status(404).json({ message: 'Connaissance introuvable.' });
          return;
        }
        if (err instanceof Error && err.message === 'FORBIDDEN_NOT_OWNER') {
          res.status(403).json({
            code: 'FORBIDDEN_NOT_OWNER',
            message: 'Tu ne peux modifier que tes propres contributions.',
          });
          return;
        }
        res.status(500).json({ message: 'Erreur lors de la mise à jour.' });
      }
    },
  );

  router.post(
    '/teacher/knowledge/:id/submit',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const updated = teacherStore.submitKnowledge(req.user!, req.params.id);
        const domains = await teacherStore.listDomains();
        res.json({ item: decorateKnowledgeItem(updated, domains) });
      } catch (err) {
        if (err instanceof Error && err.message === 'NOT_FOUND') {
          res.status(404).json({ message: 'Connaissance introuvable.' });
          return;
        }
        if (err instanceof Error && err.message === 'FORBIDDEN_NOT_OWNER') {
          res.status(403).json({
            code: 'FORBIDDEN_NOT_OWNER',
            message: 'Tu ne peux soumettre que tes propres contributions.',
          });
          return;
        }
        if (err instanceof Error && err.message === 'ALREADY_VALIDATED') {
          res.status(400).json({ message: 'Cette connaissance est déjà validée.' });
          return;
        }
        res.status(500).json({ message: 'Impossible de soumettre cette connaissance.' });
      }
    },
  );

  // STRICT SERVER-SIDE RBAC: Only admin_principal can review/validate/reject/archive!
  router.post(
    '/teacher/knowledge/:id/review',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const action = body.action;
      if (
        action !== 'start_review' &&
        action !== 'approve' &&
        action !== 'publish' &&
        action !== 'validate' &&
        action !== 'reject' &&
        action !== 'archive'
      ) {
        res.status(400).json({ message: 'Action de validation/publication invalide.' });
        return;
      }

      const rejectionReason =
        typeof body.rejectionReason === 'string' ? body.rejectionReason.trim().slice(0, 600) : '';
      if (action === 'reject' && !rejectionReason) {
        res.status(400).json({ message: 'Indique le motif du rejet pédagogique.' });
        return;
      }

      try {
        const updated = teacherStore.reviewKnowledge(
          req.user!,
          req.params.id,
          action,
          rejectionReason || undefined,
        );
        const domains = await teacherStore.listDomains();
        res.json({ item: decorateKnowledgeItem(updated, domains) });
      } catch (err) {
        if (err instanceof Error && err.message === 'ADMIN_ONLY') {
          res.status(403).json({
            code: 'ADMIN_ONLY',
            message: 'Seul l’administrateur principal peut valider ou publier une fiche.',
          });
          return;
        }
        if (err instanceof Error && err.message === 'NOT_FOUND') {
          res.status(404).json({ message: 'Connaissance introuvable.' });
          return;
        }
        if (err instanceof Error && err.message.startsWith('INDEXING_FAILED:')) {
          res.status(500).json({
            code: 'INDEXING_FAILED',
            message: `La publication a été enregistrée mais l’indexation a échoué : ${err.message.slice('INDEXING_FAILED:'.length)}. Relance la réindexation depuis « État du cerveau pédagogique ».`,
          });
          return;
        }
        res.status(500).json({ message: 'Erreur lors du traitement de la fiche.' });
      }
    },
  );

  // =========================================================================
  // FORMULAS MANAGER
  // =========================================================================

  router.get('/teacher/formulas', requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
    const domains = await teacherStore.listDomains();
    const formulas = teacherStore.listFormulas().map((f) => ({
      ...f,
      domainName: getDomainName(domains, f.domainId),
    }));
    res.json({ formulas });
  });

  router.post('/teacher/formulas', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 200) : '';
    const domainId = typeof body.domainId === 'string' ? body.domainId.trim() : '';
    const definition =
      typeof body.definition === 'string' ? body.definition.trim().slice(0, 1500) : '';
    const latex = typeof body.latex === 'string' ? body.latex.trim().slice(0, 1000) : '';
    const conditions =
      typeof body.conditions === 'string' ? body.conditions.trim().slice(0, 1000) : '';
    const numericExample =
      typeof body.numericExample === 'string' ? body.numericExample.trim().slice(0, 1500) : '';
    const interpretation =
      typeof body.interpretation === 'string' ? body.interpretation.trim().slice(0, 1500) : '';

    if (!name || !domainId || !latex || !definition) {
      res.status(400).json({
        message: 'Le nom, le domaine, la définition et l’expression LaTeX sont obligatoires.',
      });
      return;
    }

    const domains = await teacherStore.listDomains();
    if (!domains.some((d) => d.id === domainId)) {
      res.status(400).json({ message: 'Domaine invalide.' });
      return;
    }

    const created = teacherStore.createFormula(req.user!, {
      name,
      domainId,
      definition,
      latex,
      variables: sanitizeVariables(body.variables),
      conditions,
      numericExample,
      interpretation,
    });
    res.status(201).json({
      formula: { ...created, domainName: getDomainName(domains, created.domainId) },
    });
  });

  router.delete(
    '/teacher/formulas/:id',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const deleted = teacherStore.deleteFormula(req.user!, req.params.id);
        if (!deleted) {
          res.status(404).json({ message: 'Formule introuvable.' });
          return;
        }
        res.json({ ok: true });
      } catch (err) {
        if (err instanceof Error && err.message === 'FORBIDDEN_NOT_OWNER') {
          res.status(403).json({
            code: 'FORBIDDEN_NOT_OWNER',
            message: 'Tu ne peux supprimer que tes propres formules.',
          });
          return;
        }
        res.status(500).json({ message: 'Impossible de supprimer la formule.' });
      }
    },
  );

  // =========================================================================
  // DOCUMENT LEARNING (PDF, DOCX, PPTX, TXT, XLSX -> draft/review -> central lib)
  // =========================================================================

  router.get('/teacher/documents', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const domains = await teacherStore.listDomains();
    const rawCat = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const category = ALLOWED_DOC_CATEGORIES.has(rawCat as DocumentCategory)
      ? (rawCat as DocumentCategory)
      : undefined;

    const documents = teacherStore.listDocuments(category).map((d) => ({
      ...d,
      domainName: getDomainName(domains, d.domainId),
    }));
    res.json({
      documents,
      categoryCounts: teacherStore.getDocumentCategoryCounts(),
      dashboard: teacherStore.getDocumentDashboardStats(),
      maxFileSizeMb: getDocumentMaxSizeMb(),
      allowedFormats: ['pdf', 'docx', 'pptx', 'txt', 'xlsx'],
      r2Connected: false,
      d1Connected: false,
      vectorizeConnected: false,
      storageNotice: getDocumentVaultNotice(),
    });
  });

  // 9-metric Tableau de bord documentaire
  router.get(
    '/teacher/documents/dashboard',
    requireAuth,
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({
        dashboard: teacherStore.getDocumentDashboardStats(),
        categoryCounts: teacherStore.getDocumentCategoryCounts(),
      });
    },
  );

  router.get('/teacher/documents/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const doc = teacherStore.getDocumentById(req.params.id);
    if (!doc) {
      res.status(404).json({ message: 'Document introuvable.' });
      return;
    }
    const domains = await teacherStore.listDomains();
    res.json({
      document: { ...doc, domainName: getDomainName(domains, doc.domainId) },
    });
  });

  router.get('/teacher/documents/:id/download', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const doc = teacherStore.getDocumentById(req.params.id);
    if (!doc) {
      res.status(404).json({ message: 'Document introuvable.' });
      return;
    }
    // Teachers can access their own documents; principal admin can access all
    if (!isAuthorizedAdmin(req.user) && doc.authorId !== req.user!.id) {
      res.status(403).json({ message: 'Accès non autorisé à ce document original.' });
      return;
    }
    if (!doc.localVaultKey) {
      res.status(404).json({
        message: 'Le fichier original n’est pas stocké pour ce document importé avant l’Étape 4.',
      });
      return;
    }
    const buffer = readDocumentFromVault(doc.localVaultKey);
    if (!buffer) {
      res.status(404).json({ message: 'Fichier original introuvable dans le coffre sécurisé.' });
      return;
    }
    const safeName = sanitizeOriginalFilename(doc.filename);
    res.setHeader('Content-Type', doc.mimeType || getMimeTypeForFileType(doc.fileType));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.send(buffer);
  });

  router.post(
    '/teacher/documents/import',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const filename = sanitizeOriginalFilename(
          typeof body.filename === 'string' ? body.filename : '',
        );
        const fileType = typeof body.fileType === 'string' ? body.fileType.toLowerCase() : '';
        const domainId = typeof body.domainId === 'string' ? body.domainId.trim() : '';
        const chapter =
          typeof body.chapter === 'string' && body.chapter.trim()
            ? body.chapter.trim().slice(0, 200)
            : filename.replace(/\.[^.]+$/, '') || 'Chapitre importé';
        const dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64 : '';
        const forceReprocess = body.forceReprocess === true;

        if (!filename || !ALLOWED_DOC_TYPES.has(fileType as DocumentFileType)) {
          res.status(400).json({
            message: 'Format non pris en charge. Utilise PDF, DOCX, PPTX, TXT ou XLSX.',
          });
          return;
        }
        const maxBytes = getDocumentMaxSizeBytes();
        const maxBase64 = getDocumentMaxBase64Length();
        if (!dataBase64 || dataBase64.length > maxBase64) {
          res.status(400).json({
            message: `Fichier vide ou dépassant la taille maximale autorisée (${getDocumentMaxSizeMb()} Mo).`,
          });
          return;
        }
        const domains = await teacherStore.listDomains();
        if (!domains.some((d) => d.id === domainId)) {
          res.status(400).json({ message: 'Sélectionne un domaine valide.' });
          return;
        }

        const buffer = Buffer.from(dataBase64, 'base64');
        if (buffer.length === 0 || buffer.length > maxBytes) {
          res.status(400).json({
            message: `Fichier invalide ou dépassant la taille maximale autorisée (${getDocumentMaxSizeMb()} Mo).`,
          });
          return;
        }

        // Magic-byte & content signature validation
        const sigCheck = validateFileSignature(buffer, fileType as DocumentFileType);
        if (!sigCheck.valid) {
          const docId = `doc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
          const errDoc = teacherStore.addDocument(
            req.user!,
            {
              filename,
              fileType: fileType as DocumentFileType,
              mimeType: getMimeTypeForFileType(fileType as DocumentFileType),
              sizeBytes: buffer.length,
              sha256: computeSha256(buffer),
              domainId,
              chapter,
              r2ObjectKey: null,
              localVaultKey: null,
              documentCategory: 'error',
              extractionStatus: 'erreur',
              extractionNote: sigCheck.reason,
              extractionWarnings: sigCheck.reason ? [sigCheck.reason] : [],
              pageCount: null,
              pagesProcessed: 0,
              ocrUsed: false,
              analysisMode: 'error',
              chapters: [],
              extractedTables: [],
              processingLogs: [
                {
                  id: `plog-${crypto.randomBytes(3).toString('hex')}`,
                  step: 'validation_fichier',
                  status: 'error',
                  message: sigCheck.reason || 'Signature de fichier invalide.',
                  timestamp: new Date().toISOString(),
                },
              ],
              extractedTextPreview: '',
              proposedConcepts: [],
            },
            docId,
          );
          res.status(400).json({
            code: 'INVALID_FILE_SIGNATURE',
            message: sigCheck.reason || 'Fichier invalide ou mal formaté.',
            document: { ...errDoc, domainName: getDomainName(domains, errDoc.domainId) },
          });
          return;
        }

        // SHA-256 deduplication to avoid unnecessary reprocessing
        const sha256 = computeSha256(buffer);
        if (!forceReprocess) {
          const existing = teacherStore.findDocumentBySha256(sha256);
          if (existing) {
            res.status(409).json({
              code: 'DUPLICATE_DOCUMENT',
              message: `Ce document identique a déjà été importé sous le nom « ${existing.filename} ».`,
              existingDocument: {
                ...existing,
                domainName: getDomainName(domains, existing.domainId),
              },
            });
            return;
          }
        }

        // Store original bytes in secure local vault (R2 placeholder)
        const docId = `doc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
        const localVaultKey = saveDocumentToVault(docId, filename, buffer);

        // Step A & B1: Extract ALL pages/units losslessly (NO 55k cap!) and save to sidecar JSON
        const extracted = await extractDocumentPages(buffer, fileType as DocumentFileType);
        if (extracted.pages.length === 0) {
          const errDoc = teacherStore.addDocument(
            req.user!,
            {
              filename,
              fileType: fileType as DocumentFileType,
              mimeType: getMimeTypeForFileType(fileType as DocumentFileType),
              sizeBytes: buffer.length,
              sha256,
              domainId,
              chapter,
              r2ObjectKey: null,
              localVaultKey,
              documentCategory: 'error',
              extractionStatus: 'erreur',
              processingState: 'error',
              extractionNote: extracted.warnings[0] || 'Aucun contenu exploitable détecté.',
              extractionWarnings: extracted.warnings,
              pageCount: 0,
              pagesProcessed: 0,
              pagesRemaining: 0,
              pageUnits: [],
              totalExtractedChars: 0,
              ocrUsed: false,
              analysisMode: 'error',
              chapters: [],
              extractedTables: [],
              processingLogs: extracted.logs,
              extractedTextPreview: '',
              proposedConcepts: [],
            },
            docId,
          );
          res.status(400).json({
            code: 'EMPTY_DOCUMENT',
            message: 'Aucun texte exploitable détecté dans ce document.',
            document: { ...errDoc, domainName: getDomainName(domains, errDoc.domainId) },
          });
          return;
        }

        saveDocumentPagesSidecar(docId, extracted.pages);
        const pageUnits = extracted.pages.map((p) => ({
          index: p.index,
          pageLabel: p.pageLabel,
          charCount: p.text.length,
          status: 'pending' as const,
          attempts: 0,
          conceptsCount: 0,
        }));

        // Register document IMMEDIATELY in 2i-store.json so it is never lost on timeout!
        const doc = teacherStore.addDocument(
          req.user!,
          {
            filename,
            fileType: fileType as DocumentFileType,
            mimeType: getMimeTypeForFileType(fileType as DocumentFileType),
            sizeBytes: buffer.length,
            sha256,
            domainId,
            chapter,
            r2ObjectKey: null, // Cloudflare R2 not connected yet
            localVaultKey,
            documentCategory: 'analyzing',
            extractionStatus: 'partiel',
            processingState: 'queued',
            extractionNote: `0/${pageUnits.length} page(s)/unité(s) analysée(s) — prêt pour l'analyse progressive.`,
            extractionWarnings: extracted.warnings,
            pageCount: pageUnits.length,
            pagesProcessed: 0,
            pagesRemaining: pageUnits.length,
            pageUnits,
            totalExtractedChars: extracted.totalExtractedChars,
            ocrUsed: false,
            analysisMode: 'gemini_structured',
            chapters: [],
            extractedTables: extracted.tables,
            processingLogs: [
              {
                id: `plog-${crypto.randomBytes(3).toString('hex')}`,
                step: 'validation_fichier',
                status: 'ok',
                message: `Fichier ${fileType.toUpperCase()} validé (${(buffer.length / 1024).toFixed(1)} Ko, empreinte SHA-256 vérifiée).`,
                timestamp: new Date().toISOString(),
              },
              ...extracted.logs,
            ],
            extractedTextPreview: extracted.preview,
            proposedConcepts: [],
          },
          docId,
        );

        res.status(201).json({
          document: { ...doc, domainName: getDomainName(domains, doc.domainId) },
          dashboard: teacherStore.getDocumentDashboardStats(),
        });
      } catch (err) {
        console.error('[2i-docs] import error:', err);
        res.status(500).json({
          message:
            err instanceof Error
              ? `Erreur lors de l’importation : ${err.message}`
              : 'Erreur lors de l’importation du document.',
        });
      }
    },
  );

  // Progressive batch processing endpoint: analyzes next pending/error units and persists immediately
  router.post(
    '/teacher/documents/:id/process-next',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const doc = teacherStore.getDocumentById(req.params.id);
      if (!doc) {
        res.status(404).json({ message: 'Document introuvable.' });
        return;
      }
      if (!isAuthorizedAdmin(req.user) && doc.authorId !== req.user!.id) {
        res.status(403).json({ message: 'Action réservée à l’auteur ou à l’administrateur.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const retryErrors = body.retryErrors === true;
      const requestedBatchSize = Number(body.batchSize);
      const batchSize =
        Number.isFinite(requestedBatchSize) && requestedBatchSize >= 1
          ? Math.min(4, Math.floor(requestedBatchSize))
          : doc.fileType === 'pdf'
            ? 1
            : 2;

      const domains = await teacherStore.listDomains();

      // Ensure sidecar exists (if missing, transparently rebuild from vault file)
      let sidecar = readDocumentPagesSidecar(doc.id);
      if (!sidecar || sidecar.length === 0) {
        if (!doc.localVaultKey) {
          res.status(400).json({
            message: 'Contenu source introuvable pour ce document. Réimporte-le.',
          });
          return;
        }
        const buffer = readDocumentFromVault(doc.localVaultKey);
        if (!buffer) {
          res.status(404).json({ message: 'Fichier original introuvable dans le stockage local.' });
          return;
        }
        const extracted = await extractDocumentPages(buffer, doc.fileType);
        saveDocumentPagesSidecar(doc.id, extracted.pages);
        sidecar = extracted.pages;
        if (!Array.isArray(doc.pageUnits) || doc.pageUnits.length === 0) {
          teacherStore.resetDocumentForReprocess(
            req.user!,
            doc.id,
            extracted.pages.map((p) => ({
              index: p.index,
              pageLabel: p.pageLabel,
              charCount: p.text.length,
              status: 'pending' as const,
              attempts: 0,
              conceptsCount: 0,
            })),
            extracted.tables,
            extracted.warnings,
            extracted.totalExtractedChars,
            extracted.preview,
            extracted.logs,
          );
        }
      }

      const currentDoc = teacherStore.getDocumentById(doc.id)!;
      const units = currentDoc.pageUnits ?? [];
      const eligible = units.filter((u) =>
        retryErrors ? u.status === 'error' || u.status === 'pending' : u.status === 'pending' || u.status === 'processing',
      );

      if (eligible.length === 0) {
        const doneCount = units.filter((u) => u.status === 'done').length;
        const errCount = units.filter((u) => u.status === 'error').length;
        res.json({
          done: errCount === 0 && doneCount === units.length,
          pagesProcessed: doneCount,
          pagesRemaining: units.length - doneCount,
          pageCount: units.length,
          errorCount: errCount,
          processingState: currentDoc.processingState,
          document: { ...currentDoc, domainName: getDomainName(domains, currentDoc.domainId) },
          dashboard: teacherStore.getDocumentDashboardStats(),
        });
        return;
      }

      const selectedMeta = eligible.slice(0, batchSize);
      const selectedIndices = new Set(selectedMeta.map((u) => u.index));
      const selectedUnits = sidecar.filter((p) => selectedIndices.has(p.index));

      teacherStore.markDocumentUnitsProcessing(doc.id, selectedMeta.map((u) => u.index));

      const pdfBuffer =
        currentDoc.fileType === 'pdf' && currentDoc.localVaultKey
          ? readDocumentFromVault(currentDoc.localVaultKey)
          : null;

      try {
        const batchResults = await analyzePageUnitBatch({
          units: selectedUnits,
          defaultDomainId: currentDoc.domainId,
          defaultChapter: currentDoc.chapter,
          domains,
          fileType: currentDoc.fileType,
          pdfBuffer,
          existingConceptCount: currentDoc.proposedConcepts.length,
        });

        const updated = teacherStore.applyProcessedBatch(doc.id, batchResults)!;
        const nextUnits = updated.pageUnits ?? [];
        const doneCount = nextUnits.filter((u) => u.status === 'done').length;
        const errCount = nextUnits.filter((u) => u.status === 'error').length;
        const firstErr = batchResults.find((r) => !r.ok)?.error;

        res.json({
          done: errCount === 0 && doneCount === nextUnits.length,
          pagesProcessed: doneCount,
          pagesRemaining: nextUnits.length - doneCount,
          pageCount: nextUnits.length,
          errorCount: errCount,
          processingState: updated.processingState,
          batchProcessedLabels: batchResults.map((r) => r.pageLabel),
          batchError: firstErr,
          document: { ...updated, domainName: getDomainName(domains, updated.domainId) },
          dashboard: teacherStore.getDocumentDashboardStats(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erreur lors du traitement du lot.';
        const failResults = selectedUnits.map((u) => ({
          unitIndex: u.index,
          pageLabel: u.pageLabel,
          ok: false,
          error: msg,
          chapters: [],
          concepts: [],
          tables: [],
          extractedChars: u.text.length,
          ocrUsed: false,
          warnings: [],
        }));
        const updated = teacherStore.applyProcessedBatch(doc.id, failResults)!;
        const nextUnits = updated.pageUnits ?? [];
        res.status(500).json({
          done: false,
          pagesProcessed: nextUnits.filter((u) => u.status === 'done').length,
          pagesRemaining: nextUnits.filter((u) => u.status !== 'done').length,
          pageCount: nextUnits.length,
          errorCount: nextUnits.filter((u) => u.status === 'error').length,
          processingState: updated.processingState,
          batchError: msg,
          message: msg,
          document: { ...updated, domainName: getDomainName(domains, updated.domainId) },
          dashboard: teacherStore.getDocumentDashboardStats(),
        });
      }
    },
  );

  // Pause progressive processing cleanly (completed pages stay saved!)
  router.post(
    '/teacher/documents/:id/pause',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const updated = teacherStore.pauseDocumentProcessing(req.user!, req.params.id);
        if (!updated) {
          res.status(404).json({ message: 'Document introuvable.' });
          return;
        }
        const domains = await teacherStore.listDomains();
        res.json({
          document: { ...updated, domainName: getDomainName(domains, updated.domainId) },
          dashboard: teacherStore.getDocumentDashboardStats(),
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'FORBIDDEN_NOT_OWNER') {
          res.status(403).json({ message: 'Action réservée à l’auteur ou à l’administrateur.' });
          return;
        }
        res.status(500).json({ message: 'Impossible de mettre en pause.' });
      }
    },
  );

  router.post(
    '/teacher/documents/:id/archive',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const archive = req.body?.archive !== false;
        const updated = teacherStore.updateDocumentCategory(
          req.user!,
          req.params.id,
          archive ? 'archived' : 'pending_review',
        );
        if (!updated) {
          res.status(404).json({ message: 'Document introuvable.' });
          return;
        }
        const domains = await teacherStore.listDomains();
        res.json({
          document: { ...updated, domainName: getDomainName(domains, updated.domainId) },
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'FORBIDDEN_NOT_OWNER') {
          res.status(403).json({ message: 'Action réservée à l’auteur ou à l’administrateur.' });
          return;
        }
        res.status(500).json({ message: 'Impossible de mettre à jour ce document.' });
      }
    },
  );

  router.post(
    '/teacher/documents/:id/reprocess',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const doc = teacherStore.getDocumentById(req.params.id);
      if (!doc) {
        res.status(404).json({ message: 'Document introuvable.' });
        return;
      }
      if (!isAuthorizedAdmin(req.user) && doc.authorId !== req.user!.id) {
        res.status(403).json({ message: 'Action réservée à l’auteur ou à l’administrateur.' });
        return;
      }
      if (!doc.localVaultKey) {
        res.status(400).json({
          message: 'Fichier original indisponible pour relancer l’analyse.',
        });
        return;
      }
      const buffer = readDocumentFromVault(doc.localVaultKey);
      if (!buffer) {
        res.status(404).json({ message: 'Fichier original introuvable dans le stockage local.' });
        return;
      }
      try {
        const domains = await teacherStore.listDomains();
        const extracted = await extractDocumentPages(buffer, doc.fileType);
        saveDocumentPagesSidecar(doc.id, extracted.pages);
        const pageUnits = extracted.pages.map((p) => ({
          index: p.index,
          pageLabel: p.pageLabel,
          charCount: p.text.length,
          status: 'pending' as const,
          attempts: 0,
          conceptsCount: 0,
        }));
        const updated = teacherStore.resetDocumentForReprocess(
          req.user!,
          doc.id,
          pageUnits,
          extracted.tables,
          extracted.warnings,
          extracted.totalExtractedChars,
          extracted.preview,
          extracted.logs,
        );
        res.json({
          document: { ...updated!, domainName: getDomainName(domains, updated!.domainId) },
          dashboard: teacherStore.getDocumentDashboardStats(),
        });
      } catch {
        res.status(500).json({ message: 'Erreur lors de la préparation de la réanalyse.' });
      }
    },
  );

  // Add missed notion manually to a document
  router.post(
    '/teacher/documents/:id/concepts',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const title = typeof body.title === 'string' ? body.title.trim() : '';
        if (!title) {
          res.status(400).json({ message: 'Le titre de la notion est obligatoire.' });
          return;
        }
        const result = teacherStore.addDocumentConcept(req.user!, req.params.id, {
          title,
          domainId: typeof body.domainId === 'string' ? body.domainId.trim() : undefined,
          subdomainId: typeof body.subdomainId === 'string' ? body.subdomainId.trim() : undefined,
          chapter: typeof body.chapter === 'string' ? body.chapter.trim() : '',
          definition: typeof body.definition === 'string' ? body.definition.trim() : '',
          detailedExplanation:
            typeof body.detailedExplanation === 'string' ? body.detailedExplanation.trim() : '',
          formulaLatex: typeof body.formulaLatex === 'string' ? body.formulaLatex.trim() || undefined : undefined,
          sourcePage: typeof body.sourcePage === 'string' ? body.sourcePage.trim() || undefined : undefined,
          confidence: 'elevee',
        });
        if (!result) {
          res.status(404).json({ message: 'Document introuvable.' });
          return;
        }
        const domains = await teacherStore.listDomains();
        res.status(201).json({
          document: { ...result.doc, domainName: getDomainName(domains, result.doc.domainId) },
          concept: result.concept,
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'FORBIDDEN_NOT_OWNER') {
          res.status(403).json({ message: 'Action réservée à l’auteur ou à l’administrateur.' });
          return;
        }
        res.status(500).json({ message: 'Erreur lors de l’ajout de la notion.' });
      }
    },
  );

  // Merge duplicate extracted concepts
  router.post(
    '/teacher/documents/:id/concepts/merge',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const conceptIds = asStringArray(body.conceptIds, 10, 80);
        const mergedTitle = typeof body.mergedTitle === 'string' ? body.mergedTitle.trim() : undefined;
        const result = teacherStore.mergeDocumentConcepts(
          req.user!,
          req.params.id,
          conceptIds,
          mergedTitle,
        );
        if (!result) {
          res.status(404).json({ message: 'Document introuvable.' });
          return;
        }
        const domains = await teacherStore.listDomains();
        res.json({
          document: { ...result.doc, domainName: getDomainName(domains, result.doc.domainId) },
          merged: result.merged,
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'FORBIDDEN_NOT_OWNER') {
          res.status(403).json({ message: 'Action réservée à l’auteur ou à l’administrateur.' });
          return;
        }
        if (err instanceof Error && err.message === 'MIN_TWO_CONCEPTS') {
          res.status(400).json({
            message: 'Sélectionne au moins 2 notions non converties à fusionner.',
          });
          return;
        }
        res.status(500).json({ message: 'Erreur lors de la fusion des notions.' });
      }
    },
  );

  // Edit an extracted concept before validation
  router.put(
    '/teacher/documents/:id/concepts/:conceptId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body ?? {}) as Partial<ProposedConcept>;
        const patch: Partial<ProposedConcept> = {};
        if (typeof body.title === 'string') patch.title = body.title.slice(0, 200);
        if (typeof body.domainId === 'string') patch.domainId = body.domainId;
        if (typeof body.subdomainId === 'string') patch.subdomainId = body.subdomainId;
        if (typeof body.chapter === 'string') patch.chapter = body.chapter.slice(0, 200);
        if (typeof body.definition === 'string') patch.definition = body.definition.slice(0, 4000);
        if (typeof body.detailedExplanation === 'string') {
          patch.detailedExplanation = body.detailedExplanation.slice(0, 12000);
        }
        if (typeof body.sourcePage === 'string') patch.sourcePage = body.sourcePage.slice(0, 40);
        if (typeof body.formulaLatex === 'string') patch.formulaLatex = body.formulaLatex.slice(0, 600);
        if (Array.isArray(body.formulas)) patch.formulas = sanitizeFormulas(body.formulas);
        if (Array.isArray(body.variables)) patch.variables = sanitizeVariables(body.variables);
        if (Array.isArray(body.examples)) patch.examples = sanitizeExamples(body.examples);
        if (Array.isArray(body.applications)) patch.applications = asStringArray(body.applications, 20, 400);
        if (Array.isArray(body.exercises)) patch.exercises = sanitizeExercises(body.exercises);
        if (Array.isArray(body.corrections)) patch.corrections = asStringArray(body.corrections, 20, 2000);
        if (Array.isArray(body.tablesMarkdown)) patch.tablesMarkdown = asStringArray(body.tablesMarkdown, 10, 6000);
        if (Array.isArray(body.warnings)) patch.warnings = asStringArray(body.warnings, 10, 400);
        if (body.confidence === 'elevee' || body.confidence === 'moyenne' || body.confidence === 'faible') {
          patch.confidence = body.confidence;
        }

        const result = teacherStore.updateDocumentConcept(
          req.user!,
          req.params.id,
          req.params.conceptId,
          patch,
        );
        if (!result) {
          res.status(404).json({ message: 'Document ou notion introuvable.' });
          return;
        }
        const domains = await teacherStore.listDomains();
        res.json({
          document: { ...result.doc, domainName: getDomainName(domains, result.doc.domainId) },
          concept: result.concept,
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'FORBIDDEN_NOT_OWNER') {
          res.status(403).json({ message: 'Action réservée à l’auteur ou à l’administrateur.' });
          return;
        }
        res.status(500).json({ message: 'Erreur lors de la modification de la notion.' });
      }
    },
  );

  // Split an overly long extracted concept into 2 independent notions
  router.post(
    '/teacher/documents/:id/concepts/:conceptId/split',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const result = teacherStore.splitDocumentConcept(
          req.user!,
          req.params.id,
          req.params.conceptId,
        );
        if (!result) {
          res.status(404).json({ message: 'Document ou notion introuvable.' });
          return;
        }
        const domains = await teacherStore.listDomains();
        res.json({
          document: { ...result.doc, domainName: getDomainName(domains, result.doc.domainId) },
          parts: result.parts,
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'FORBIDDEN_NOT_OWNER') {
          res.status(403).json({ message: 'Action réservée à l’auteur ou à l’administrateur.' });
          return;
        }
        if (err instanceof Error && err.message === 'ALREADY_CONVERTED') {
          res.status(400).json({ message: 'Impossible de scinder une notion déjà intégrée.' });
          return;
        }
        res.status(500).json({ message: 'Erreur lors du découpage de la notion.' });
      }
    },
  );

  // Delete an incorrect extracted concept
  router.delete(
    '/teacher/documents/:id/concepts/:conceptId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const updated = teacherStore.deleteDocumentConcept(
          req.user!,
          req.params.id,
          req.params.conceptId,
        );
        if (!updated) {
          res.status(404).json({ message: 'Document ou notion introuvable.' });
          return;
        }
        const domains = await teacherStore.listDomains();
        res.json({
          document: { ...updated, domainName: getDomainName(domains, updated.domainId) },
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'FORBIDDEN_NOT_OWNER') {
          res.status(403).json({ message: 'Action réservée à l’auteur ou à l’administrateur.' });
          return;
        }
        res.status(500).json({ message: 'Erreur lors de la suppression.' });
      }
    },
  );

  // Individual conversion to central library draft / pending submission
  router.post(
    '/teacher/documents/:id/concepts/:conceptId/convert',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const submitImmediately = req.body?.submitImmediately === true;
        const result = teacherStore.convertDocumentConceptToKnowledge(
          req.user!,
          req.params.id,
          req.params.conceptId,
          { submitImmediately },
        );
        if (!result) {
          res.status(404).json({ message: 'Document ou notion introuvable.' });
          return;
        }
        const domains = await teacherStore.listDomains();
        res.status(201).json({
          document: { ...result.doc, domainName: getDomainName(domains, result.doc.domainId) },
          item: decorateKnowledgeItem(result.item, domains),
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'FORBIDDEN_NOT_OWNER') {
          res.status(403).json({ message: 'Action réservée à l’auteur ou à l’administrateur.' });
          return;
        }
        res.status(500).json({ message: 'Erreur lors de la conversion en brouillon.' });
      }
    },
  );

  // Step D: Submit an extracted notion for moderator validation
  router.post(
    '/teacher/documents/:id/concepts/:conceptId/submit',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const result = teacherStore.submitDocumentConcept(
          req.user!,
          req.params.id,
          req.params.conceptId,
        );
        if (!result) {
          res.status(404).json({ message: 'Document ou notion introuvable.' });
          return;
        }
        const domains = await teacherStore.listDomains();
        res.json({
          document: { ...result.doc, domainName: getDomainName(domains, result.doc.domainId) },
          concept: result.concept,
          item: decorateKnowledgeItem(result.item, domains),
          dashboard: teacherStore.getDocumentDashboardStats(),
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'FORBIDDEN_NOT_OWNER') {
          res.status(403).json({ message: 'Action réservée à l’auteur ou à l’administrateur.' });
          return;
        }
        if (err instanceof Error && err.message === 'ALREADY_PUBLISHED') {
          res.status(400).json({ message: 'Cette notion est déjà validée et publiée.' });
          return;
        }
        res.status(500).json({ message: 'Erreur lors de la soumission.' });
      }
    },
  );

  // Steps E & F: STRICT moderator-only validation/publication/rejection/archive of an extracted notion
  router.post(
    '/teacher/documents/:id/concepts/:conceptId/review',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const action = body.action;
        if (action !== 'publish' && action !== 'reject' && action !== 'archive') {
          res.status(400).json({ message: 'Action invalide (publish, reject ou archive).' });
          return;
        }
        const rejectionReason =
          typeof body.rejectionReason === 'string'
            ? body.rejectionReason.trim().slice(0, 600)
            : '';
        if (action === 'reject' && !rejectionReason) {
          res.status(400).json({ message: 'Indique le motif du refus.' });
          return;
        }

        const result = teacherStore.reviewDocumentConcept(
          req.user!,
          req.params.id,
          req.params.conceptId,
          action,
          rejectionReason || undefined,
        );
        if (!result) {
          res.status(404).json({ message: 'Document ou notion introuvable.' });
          return;
        }
        const domains = await teacherStore.listDomains();
        res.json({
          document: { ...result.doc, domainName: getDomainName(domains, result.doc.domainId) },
          concept: result.concept,
          item: result.item ? decorateKnowledgeItem(result.item, domains) : undefined,
          dashboard: teacherStore.getDocumentDashboardStats(),
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'FORBIDDEN_ADMIN_ONLY') {
          res.status(403).json({
            message:
              'La validation, la publication et le refus sont strictement réservés au modérateur / administrateur principal.',
          });
          return;
        }
        if (err instanceof Error && err.message === 'REJECTION_REASON_REQUIRED') {
          res.status(400).json({ message: 'Indique le motif du refus.' });
          return;
        }
        if (err instanceof Error && err.message.startsWith('INDEXING_FAILED:')) {
          res.status(500).json({
            message: `Indexation échouée : ${err.message.slice('INDEXING_FAILED:'.length)}`,
          });
          return;
        }
        res.status(500).json({ message: 'Erreur lors de la validation.' });
      }
    },
  );

  // Batch conversion (draft/submit) or moderator-only batch validation/publication/rejection
  router.post(
    '/teacher/documents/:id/batch-validate',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const conceptIds = asStringArray(body.conceptIds, 50, 80);
        const rawMode = typeof body.mode === 'string' ? body.mode : 'draft';
        const mode: 'draft' | 'submit' | 'publish' | 'reject' =
          rawMode === 'publish'
            ? 'publish'
            : rawMode === 'submit'
              ? 'submit'
              : rawMode === 'reject'
                ? 'reject'
                : 'draft';
        const rejectionReason =
          typeof body.rejectionReason === 'string'
            ? body.rejectionReason.trim().slice(0, 600)
            : '';

        if (conceptIds.length === 0) {
          res.status(400).json({ message: 'Sélectionne au moins une notion.' });
          return;
        }
        if ((mode === 'publish' || mode === 'reject') && !isAuthorizedAdmin(req.user)) {
          res.status(403).json({
            message:
              'La validation, la publication et le refus par lot sont strictement réservés au modérateur / administrateur principal.',
          });
          return;
        }
        if (mode === 'reject' && !rejectionReason) {
          res.status(400).json({ message: 'Indique le motif du refus pour le lot.' });
          return;
        }

        const result = teacherStore.batchValidateDocumentConcepts(
          req.user!,
          req.params.id,
          conceptIds,
          mode,
          rejectionReason || undefined,
        );
        const domains = await teacherStore.listDomains();
        res.json({
          document: { ...result.doc, domainName: getDomainName(domains, result.doc.domainId) },
          items: result.items.map((item) => decorateKnowledgeItem(item, domains)),
          errors: result.errors,
          dashboard: teacherStore.getDocumentDashboardStats(),
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'FORBIDDEN_ADMIN_ONLY') {
          res.status(403).json({
            message: 'Validation par lot réservée à l’administrateur principal.',
          });
          return;
        }
        if (err instanceof Error && err.message === 'REJECTION_REASON_REQUIRED') {
          res.status(400).json({ message: 'Indique le motif du refus.' });
          return;
        }
        if (err instanceof Error && err.message === 'NOT_FOUND') {
          res.status(404).json({ message: 'Document introuvable.' });
          return;
        }
        res.status(500).json({ message: 'Erreur lors du traitement par lot.' });
      }
    },
  );

  // =========================================================================
  // LEARNING REQUESTS (auto-fed by in-domain absent questions)
  // =========================================================================

  router.get(
    '/teacher/learning-requests',
    requireAuth,
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ requests: teacherStore.listLearningRequests() });
    },
  );

  router.post(
    '/teacher/learning-requests/:id/status',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const status = body.status;
      if (typeof status !== 'string' || !ALLOWED_LEARNING_STATUSES.has(status as LearningRequestStatus)) {
        res.status(400).json({ message: 'Statut de demande invalide.' });
        return;
      }
      const updated = teacherStore.updateLearningRequestStatus(
        req.user!,
        req.params.id,
        status as LearningRequestStatus,
      );
      if (!updated) {
        res.status(404).json({ message: 'Demande d’apprentissage introuvable.' });
        return;
      }
      res.json({ request: updated });
    },
  );

  // =========================================================================
  // ADMIN ONLY: TEACHERS, DOMAINS & AUDIT HISTORY
  // =========================================================================

  router.get(
    '/admin/teachers',
    requireAuth,
    requireAdmin,
    (_req: AuthenticatedRequest, res: Response) => {
      const users = teacherStore.listUsers();
      const allKnowledge = teacherStore.listAllExtendedKnowledge();
      const allDocs = teacherStore.listDocuments();

      res.json({
        teachers: users.map((u) => ({
          ...u,
          contributionsCount: allKnowledge.filter((k) => k.authorId === u.id).length,
          validatedCount: allKnowledge.filter(
            (k) => k.authorId === u.id && k.status === 'valide',
          ).length,
          documentsCount: allDocs.filter((d) => d.authorId === u.id).length,
        })),
      });
    },
  );

  router.post(
    '/admin/teachers',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const email = typeof body.email === 'string' ? body.email.trim() : '';
        const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const domainIds = asStringArray(body.domainIds, 20, 80);
        const bio = typeof body.bio === 'string' ? body.bio.trim().slice(0, 500) : undefined;

        if (!isValidEmail(email)) {
          res.status(400).json({ message: 'Adresse e-mail enseignant invalide.' });
          return;
        }
        if (!fullName || fullName.length < 2) {
          res.status(400).json({ message: 'Le nom complet de l’enseignant est requis.' });
          return;
        }
        if (password.length < 8) {
          res
            .status(400)
            .json({ message: 'Le mot de passe initial doit contenir au moins 8 caractères.' });
          return;
        }

        const teacher = await teacherStore.createTeacher(req.user!, {
          email,
          fullName,
          password,
          domainIds,
          bio,
        });
        res.status(201).json({ teacher });
      } catch (err) {
        if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
          res.status(409).json({ message: 'Un compte existe déjà avec cette adresse e-mail.' });
          return;
        }
        res.status(500).json({ message: 'Erreur lors de la création de l’enseignant.' });
      }
    },
  );

  router.put(
    '/admin/teachers/:id',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const updated = teacherStore.updateTeacher(req.user!, req.params.id, {
          fullName: typeof body.fullName === 'string' ? body.fullName : undefined,
          domainIds: Array.isArray(body.domainIds) ? asStringArray(body.domainIds, 20, 80) : undefined,
          active: typeof body.active === 'boolean' ? body.active : undefined,
          bio: typeof body.bio === 'string' ? body.bio.slice(0, 500) : undefined,
        });
        if (!updated) {
          res.status(404).json({ message: 'Enseignant introuvable.' });
          return;
        }
        res.json({ teacher: updated });
      } catch (err) {
        if (err instanceof Error && err.message === 'CANNOT_DEACTIVATE_ADMIN') {
          res
            .status(400)
            .json({ message: 'Impossible de désactiver le compte administrateur principal.' });
          return;
        }
        res.status(500).json({ message: 'Erreur lors de la mise à jour du compte.' });
      }
    },
  );

  router.get(
    '/admin/teachers/:id/contributions',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      res.json(teacherStore.getTeacherContributions(req.params.id));
    },
  );

  // Admin: list & search ALL registered accounts (students, teachers, admin)
  router.get(
    '/admin/users',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const query = typeof req.query.q === 'string' ? req.query.q : '';
      const rawRole = typeof req.query.role === 'string' ? req.query.role : 'all';
      const roleFilter: UserRole | 'all' =
        rawRole === 'etudiant' || rawRole === 'enseignant' || rawRole === 'admin_principal'
          ? rawRole
          : 'all';

      const users = teacherStore.listAllUsers(query, roleFilter);
      const allKnowledge = teacherStore.listAllExtendedKnowledge();
      const allDocs = teacherStore.listDocuments();

      res.json({
        users: users.map((u) => ({
          ...u,
          contributionsCount: allKnowledge.filter((k) => k.authorId === u.id).length,
          validatedCount: allKnowledge.filter(
            (k) => k.authorId === u.id && k.status === 'valide',
          ).length,
          documentsCount: allDocs.filter((d) => d.authorId === u.id).length,
        })),
      });
    },
  );

  router.get(
    '/admin/users/:id/profile',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const profile = teacherStore.getUserProfileSummary(req.params.id);
      if (!profile) {
        res.status(404).json({ message: 'Utilisateur introuvable.' });
        return;
      }
      res.json(profile);
    },
  );

  router.post(
    '/admin/users/:id/role',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const nextRole = body.role;
      if (nextRole === 'admin_principal') {
        res.status(403).json({
          code: 'ADMIN_ROLE_PROTECTED',
          message:
            'Le rôle administrateur principal est strictement protégé et ne peut pas être attribué depuis cette interface.',
        });
        return;
      }
      if (nextRole !== 'enseignant' && nextRole !== 'etudiant') {
        res.status(400).json({
          message: 'Rôle invalide. Valeurs autorisées : enseignant ou etudiant.',
        });
        return;
      }
      const domainIds = Array.isArray(body.domainIds)
        ? asStringArray(body.domainIds, 20, 80)
        : undefined;

      try {
        const updated = teacherStore.changeUserRole(
          req.user!,
          req.params.id,
          nextRole,
          domainIds,
        );
        res.json({ user: updated });
      } catch (err) {
        if (err instanceof Error && err.message === 'USER_NOT_FOUND') {
          res.status(404).json({
            code: 'USER_NOT_FOUND',
            message: 'Utilisateur inscrit introuvable. Un visiteur sans compte ne peut pas être nommé enseignant.',
          });
          return;
        }
        if (err instanceof Error && err.message === 'CANNOT_MODIFY_PRIMARY_ADMIN') {
          res.status(403).json({
            code: 'CANNOT_MODIFY_PRIMARY_ADMIN',
            message: 'Le rôle de l’administrateur principal est protégé et ne peut pas être modifié.',
          });
          return;
        }
        if (err instanceof Error && err.message === 'ADMIN_ONLY') {
          res.status(403).json({ code: 'ADMIN_ONLY', message: 'Action réservée à l’administrateur principal.' });
          return;
        }
        res.status(500).json({ message: 'Impossible de modifier le rôle de cet utilisateur.' });
      }
    },
  );

  router.post(
    '/admin/domains',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
      const code = typeof body.code === 'string' ? body.code.trim().slice(0, 5) : '';
      const description =
        typeof body.description === 'string' ? body.description.trim().slice(0, 400) : '';

      if (!name) {
        res.status(400).json({ message: 'Nom du domaine requis.' });
        return;
      }
      try {
        const domain = teacherStore.addDomain(req.user!, name, code, description);
        res.status(201).json({ domain });
      } catch (err) {
        if (err instanceof Error && err.message === 'DOMAIN_EXISTS') {
          res.status(409).json({ message: 'Ce domaine existe déjà.' });
          return;
        }
        res.status(500).json({ message: 'Impossible d’ajouter ce domaine.' });
      }
    },
  );

  router.patch(
    '/admin/domains/:domainId',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const patch: { name?: string; code?: string; description?: string; active?: boolean } = {};
      if (typeof body.name === 'string') patch.name = body.name.trim().slice(0, 80);
      if (typeof body.code === 'string') patch.code = body.code.trim().slice(0, 5);
      if (typeof body.description === 'string') {
        patch.description = body.description.trim().slice(0, 400);
      }
      if (typeof body.active === 'boolean') patch.active = body.active;

      if (Object.keys(patch).length === 0) {
        res.status(400).json({ message: 'Aucune modification fournie.' });
        return;
      }

      try {
        const domain = teacherStore.updateDomain(req.user!, req.params.domainId, patch);
        res.json({ domain });
      } catch (err) {
        if (err instanceof Error && err.message === 'DOMAIN_NOT_FOUND') {
          res.status(404).json({ message: 'Domaine introuvable.' });
          return;
        }
        if (err instanceof Error && err.message === 'INVALID_DOMAIN_NAME') {
          res.status(400).json({ message: 'Nom du domaine invalide.' });
          return;
        }
        if (err instanceof Error && err.message === 'DOMAIN_EXISTS') {
          res.status(409).json({ message: 'Un autre domaine porte déjà ce nom.' });
          return;
        }
        res.status(500).json({ message: 'Impossible de modifier ce domaine.' });
      }
    },
  );

  router.delete(
    '/admin/domains/:domainId',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const force = req.query.force === 'true' || req.body?.force === true;
      try {
        const result = teacherStore.deleteDomain(req.user!, req.params.domainId, { force });
        res.json({ ok: true, ...result });
      } catch (err) {
        if (err instanceof Error && err.message === 'DOMAIN_NOT_FOUND') {
          res.status(404).json({ message: 'Domaine introuvable.' });
          return;
        }
        if (err instanceof Error && err.message === 'DOMAIN_IN_USE') {
          res.status(409).json({
            code: 'DOMAIN_IN_USE',
            message:
              'Ce domaine contient des fiches, formules ou documents. Désactivez-le ou confirmez la suppression complète.',
          });
          return;
        }
        res.status(500).json({ message: 'Impossible de supprimer ce domaine.' });
      }
    },
  );

  router.post(
    '/admin/domains/:domainId/subdomains',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
      const description =
        typeof body.description === 'string' ? body.description.trim().slice(0, 400) : '';

      if (!name) {
        res.status(400).json({ message: 'Nom du sous-domaine requis.' });
        return;
      }
      try {
        const subdomain = teacherStore.addSubdomain(
          req.user!,
          req.params.domainId,
          name,
          description,
        );
        res.status(201).json({ subdomain });
      } catch (err) {
        if (err instanceof Error && err.message === 'DOMAIN_NOT_FOUND') {
          res.status(404).json({ message: 'Domaine parent introuvable.' });
          return;
        }
        if (err instanceof Error && err.message === 'SUBDOMAIN_EXISTS') {
          res.status(409).json({ message: 'Ce sous-domaine existe déjà.' });
          return;
        }
        res.status(500).json({ message: 'Impossible d’ajouter ce sous-domaine.' });
      }
    },
  );

  router.post(
    '/admin/domains/:domainId/chapters',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 160) : '';
      if (!name) {
        res.status(400).json({ message: 'Nom du chapitre requis.' });
        return;
      }
      try {
        const chapter = teacherStore.addChapter(req.user!, req.params.domainId, name);
        res.status(201).json({ chapter });
      } catch (err) {
        if (err instanceof Error && err.message === 'DOMAIN_NOT_FOUND') {
          res.status(404).json({ message: 'Domaine parent introuvable.' });
          return;
        }
        if (err instanceof Error && err.message === 'CHAPTER_EXISTS') {
          res.status(409).json({ message: 'Ce chapitre existe déjà dans ce domaine.' });
          return;
        }
        if (err instanceof Error && err.message === 'INVALID_CHAPTER_NAME') {
          res.status(400).json({ message: 'Nom du chapitre invalide.' });
          return;
        }
        res.status(500).json({ message: 'Impossible d’ajouter ce chapitre.' });
      }
    },
  );

  router.delete(
    '/admin/domains/:domainId/chapters/:chapterId',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        teacherStore.deleteChapter(req.user!, req.params.domainId, req.params.chapterId);
        res.json({ ok: true });
      } catch (err) {
        if (
          err instanceof Error &&
          (err.message === 'DOMAIN_NOT_FOUND' || err.message === 'CHAPTER_NOT_FOUND')
        ) {
          res.status(404).json({ message: 'Domaine ou chapitre introuvable.' });
          return;
        }
        res.status(500).json({ message: 'Impossible de supprimer ce chapitre.' });
      }
    },
  );

  router.get(
    '/admin/audit-logs',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const rawLimit = Number(req.query.limit);
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 300) : 150;
      res.json({ logs: teacherStore.listAuditLogs(limit) });
    },
  );

  router.get(
    '/admin/error-logs',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const rawLimit = Number(req.query.limit);
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 200) : 100;
      res.json({ logs: teacherStore.listTechnicalErrorLogs(limit) });
    },
  );

  // =========================================================================
  // ADMIN ONLY: « ÉTAT DU CERVEAU PÉDAGOGIQUE » DIAGNOSTICS & REINDEXING
  // =========================================================================

  router.get(
    '/admin/brain/status',
    requireAuth,
    requireAdmin,
    (_req: AuthenticatedRequest, res: Response) => {
      res.json(teacherStore.getBrainDiagnostics());
    },
  );

  router.post(
    '/admin/brain/reindex',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const itemId =
        typeof body.itemId === 'string' && body.itemId.trim()
          ? body.itemId.trim()
          : undefined;
      try {
        const result = teacherStore.reindexKnowledge(req.user!, itemId);
        res.json(result);
      } catch (err) {
        if (err instanceof Error && err.message === 'NOT_FOUND') {
          res.status(404).json({ message: 'Connaissance introuvable.' });
          return;
        }
        if (err instanceof Error && err.message === 'NOT_PUBLISHED') {
          res.status(400).json({
            message: 'Seule une connaissance publiée peut être indexée pour le chat.',
          });
          return;
        }
        if (err instanceof Error && err.message.startsWith('INDEXING_FAILED:')) {
          res.status(500).json({
            code: 'INDEXING_FAILED',
            message: err.message.slice('INDEXING_FAILED:'.length),
          });
          return;
        }
        res.status(500).json({ message: 'Erreur lors de la réindexation.' });
      }
    },
  );

  router.post(
    '/admin/brain/test-search',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const query = typeof body.query === 'string' ? body.query.trim() : '';
      if (!query) {
        res.status(400).json({ message: 'Saisis une question ou un mot-clé à tester.' });
        return;
      }
      try {
        const retrieval = await runKnowledgeRetrieval(query);
        res.json({
          query: retrieval.query,
          questionCategory: retrieval.questionCategory,
          detectedDomainId: retrieval.detectedDomainId,
          detectedDomainName: retrieval.detectedDomainName,
          coverage: retrieval.coverage,
          searchMode: retrieval.searchMode,
          accessibleToChat: retrieval.matches.length > 0 && retrieval.coverage !== 'absent',
          matches: retrieval.matches.map((m) => ({
            id: m.item.id,
            code: m.item.code,
            title: m.item.title,
            score: m.score,
            lexicalScore: m.lexicalScore,
            synonymScore: m.synonymScore,
            phraseScore: m.phraseScore,
            matchedTerms: m.matchedTerms,
            matchedReasons: m.matchedReasons,
          })),
          citations: retrieval.citations,
          missingAspects: retrieval.missingAspects,
        });
      } catch {
        res.status(500).json({ message: 'Erreur lors du test de recherche.' });
      }
    },
  );

  return router;
}
