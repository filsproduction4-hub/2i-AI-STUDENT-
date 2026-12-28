/**
 * Centralized API base URL resolution for all frontend service clients.
 * - Same-origin Express backend during local / AI Studio execution (empty string).
 * - External API or Cloudflare Worker origin when VITE_API_BASE_URL is defined at build time.
 */
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

export function isStaticRouteUnavailableError(status: number): boolean {
  return status === 405 || status === 404 || status === 501;
}

export function formatHttpErrorMessage(status: number, serverMessage?: string): string {
  if (serverMessage && serverMessage.trim()) return serverMessage.trim();
  if (status === 405) {
    return 'La méthode HTTP envoyée n’est pas acceptée par ce serveur (HTTP 405). Vérifie que le backend API est bien connecté ou utilise la connexion Firebase.';
  }
  if (status === 404) {
    return 'Service API introuvable sur cet hébergement (HTTP 404).';
  }
  if (status === 501) {
    return 'Cette route serveur n’est pas activée sur ce Worker Cloudflare (HTTP 501).';
  }
  return `Erreur serveur (HTTP ${status}).`;
}
