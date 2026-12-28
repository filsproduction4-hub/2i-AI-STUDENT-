import type { Attachment } from '../types';

export const MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 Mo
export const MAX_ATTACHMENTS_PER_MESSAGE = 4;
export const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024; // 2 Mo

const ACCEPTED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'text/markdown',
]);

function inferMimeType(file: File): string {
  if (file.type && ACCEPTED_MIME_TYPES.has(file.type)) {
    return file.type;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.md')) return 'text/markdown';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return file.type;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Impossible de lire le fichier.'));
    reader.readAsDataURL(file);
  });
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Impossible de lire le fichier texte.'));
    reader.readAsText(file, 'utf-8');
  });
}

export async function fileToAttachment(file: File): Promise<Attachment> {
  const mimeType = inferMimeType(file);
  if (!ACCEPTED_MIME_TYPES.has(mimeType)) {
    throw new Error(
      `Format non supporté pour « ${file.name} ». Utilise PDF, PNG, JPG, WebP, TXT, CSV ou MD.`,
    );
  }
  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    throw new Error(`« ${file.name} » dépasse la taille limite de 5 Mo.`);
  }

  const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (mimeType.startsWith('text/')) {
    const textContent = await readAsText(file);
    return {
      id,
      name: file.name,
      mimeType,
      size: file.size,
      dataBase64: '',
      textContent,
    };
  }

  const dataUrl = await readAsDataUrl(file);
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

  return {
    id,
    name: file.name,
    mimeType,
    size: file.size,
    dataBase64: base64,
    previewUrl: mimeType.startsWith('image/') ? dataUrl : undefined,
  };
}

export async function logoFileToDataUrl(file: File): Promise<string> {
  const allowedLogoTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
  if (!allowedLogoTypes.has(file.type)) {
    throw new Error('Choisis une image PNG, JPG, WebP ou SVG pour le logo.');
  }
  if (file.size > MAX_LOGO_SIZE_BYTES) {
    throw new Error('Le logo ne doit pas dépasser 2 Mo.');
  }
  return readAsDataUrl(file);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}
