import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DocumentFileType } from './types.ts';

const VAULT_ROOT = path.resolve(process.cwd(), 'server', 'data', 'documents');

export function getDocumentMaxSizeMb(): number {
  const raw = Number(process.env.DOCUMENT_MAX_SIZE_MB);
  if (!Number.isFinite(raw) || raw < 1) return 10;
  return Math.min(25, Math.floor(raw));
}

export function getDocumentMaxSizeBytes(): number {
  return getDocumentMaxSizeMb() * 1024 * 1024;
}

export function getDocumentMaxBase64Length(): number {
  return Math.ceil((getDocumentMaxSizeBytes() * 4) / 3) + 1024;
}

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function sanitizeOriginalFilename(raw: string): string {
  const base = path.basename(raw || 'document');
  const cleaned = base
    .replace(/[^\w.\- ()éèêàùçÉÈÊÀÙÇîïôûüÎÏÔÛÜ]/g, '_')
    .replace(/\.{2,}/g, '.')
    .trim();
  return (cleaned || 'document').slice(0, 140);
}

export function getMimeTypeForFileType(fileType: DocumentFileType): string {
  switch (fileType) {
    case 'pdf':
      return 'application/pdf';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'pptx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'txt':
      return 'text/plain; charset=utf-8';
  }
}

/**
 * Validates actual file bytes against the declared document type.
 * Blocks disguised executables or corrupt non-matching payloads.
 */
export function validateFileSignature(
  buffer: Buffer,
  fileType: DocumentFileType,
): { valid: boolean; reason?: string } {
  if (!buffer || buffer.length === 0) {
    return { valid: false, reason: 'Le fichier est vide.' };
  }

  if (fileType === 'pdf') {
    const header = buffer.subarray(0, 1024).toString('latin1');
    if (!header.includes('%PDF-')) {
      return {
        valid: false,
        reason: 'Signature PDF invalide (%PDF- manquant). Le fichier est corrompu ou mal formaté.',
      };
    }
    return { valid: true };
  }

  if (fileType === 'docx' || fileType === 'pptx' || fileType === 'xlsx') {
    // Office Open XML files must start with a ZIP local header: PK\x03\x04
    const isZip =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);
    if (!isZip) {
      return {
        valid: false,
        reason: `Signature ${fileType.toUpperCase()} invalide (archive ZIP Office manquante).`,
      };
    }
    return { valid: true };
  }

  if (fileType === 'txt') {
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    let nullCount = 0;
    for (let i = 0; i < sample.length; i += 1) {
      if (sample[i] === 0) nullCount += 1;
    }
    if (nullCount > 0) {
      return {
        valid: false,
        reason: 'Fichier binaire détecté sous extension .txt. Importation refusée.',
      };
    }
    return { valid: true };
  }

  return { valid: false, reason: 'Format de document non pris en charge.' };
}

function resolveConfinedVaultPath(vaultKey: string): string {
  const safeKey = vaultKey.replace(/\\/g, '/').replace(/^\/+/, '');
  const resolved = path.resolve(VAULT_ROOT, safeKey);
  if (!resolved.startsWith(VAULT_ROOT + path.sep)) {
    throw new Error('INVALID_VAULT_PATH');
  }
  return resolved;
}

/**
 * Stores an uploaded document securely in the provisional local vault
 * mirroring future Cloudflare R2 object keys.
 */
export function saveDocumentToVault(
  docId: string,
  filename: string,
  buffer: Buffer,
): string {
  const ext = path.extname(filename).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
  const vaultKey = `${docId.replace(/[^a-zA-Z0-9_-]/g, '')}${ext}`;
  const fullPath = resolveConfinedVaultPath(vaultKey);
  fs.mkdirSync(VAULT_ROOT, { recursive: true });
  fs.writeFileSync(fullPath, buffer);
  return vaultKey;
}

export function readDocumentFromVault(vaultKey: string): Buffer | null {
  try {
    const fullPath = resolveConfinedVaultPath(vaultKey);
    if (!fs.existsSync(fullPath)) return null;
    return fs.readFileSync(fullPath);
  } catch {
    return null;
  }
}

export interface StoredPageUnitData {
  index: number;
  pageLabel: string;
  text: string;
  tables: Array<{ id: string; title: string; page?: string; markdown: string }>;
  warnings: string[];
  pdfPageStart?: number;
  pdfPageEnd?: number;
}

export function saveDocumentPagesSidecar(
  docId: string,
  pages: StoredPageUnitData[],
): string {
  const safeDocId = docId.replace(/[^a-zA-Z0-9_-]/g, '');
  const vaultKey = `${safeDocId}.pages.json`;
  const fullPath = resolveConfinedVaultPath(vaultKey);
  fs.mkdirSync(VAULT_ROOT, { recursive: true });
  const tmpPath = resolveConfinedVaultPath(`.${safeDocId}.${process.pid}.${Date.now()}.pages.tmp`);
  fs.writeFileSync(tmpPath, JSON.stringify(pages), 'utf8');
  fs.renameSync(tmpPath, fullPath);
  return vaultKey;
}

export function readDocumentPagesSidecar(docId: string): StoredPageUnitData[] | null {
  try {
    const safeDocId = docId.replace(/[^a-zA-Z0-9_-]/g, '');
    const fullPath = resolveConfinedVaultPath(`${safeDocId}.pages.json`);
    if (!fs.existsSync(fullPath)) return null;
    const raw = fs.readFileSync(fullPath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredPageUnitData[]) : null;
  } catch {
    return null;
  }
}

export function getVaultFileSize(vaultKey: string): number | null {
  try {
    const fullPath = resolveConfinedVaultPath(vaultKey);
    if (!fs.existsSync(fullPath)) return null;
    return fs.statSync(fullPath).size;
  } catch {
    return null;
  }
}

export function getDocumentVaultNotice(): string {
  return 'Stockage local sécurisé provisoire (server/data/documents). Les métadonnées sont dans server/data/2i-store.json. Cloudflare R2, D1 et Vectorize seront raccordés lors du déploiement.';
}
