import type { TeacherUser } from '../types';

const AUTH_CHANGED_EVENT = '2i:auth-changed';

export type AuthChangedListener = (user: TeacherUser | null) => void;

/**
 * Broadcasts in-app authentication changes whenever a user logs in,
 * registers, logs out, or has their session invalidated.
 */
export function notifyAuthChanged(user: TeacherUser | null): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<TeacherUser | null>(AUTH_CHANGED_EVENT, { detail: user }));
}

export function subscribeAuthChanged(listener: AuthChangedListener): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<TeacherUser | null>;
    listener(custom.detail ?? null);
  };
  window.addEventListener(AUTH_CHANGED_EVENT, handler);
  return () => {
    window.removeEventListener(AUTH_CHANGED_EVENT, handler);
  };
}

/**
 * Admin panel access is strictly controlled by the server-computed flag
 * (`canAccessAdminPanel`), which is true only for the designated admin account.
 */
export function isAdminPanelAuthorized(user: TeacherUser | null | undefined): boolean {
  return Boolean(user && user.canAccessAdminPanel === true && user.role === 'admin_principal');
}

export function isTeacherAccount(user: TeacherUser | null | undefined): boolean {
  return Boolean(user && user.role === 'enseignant');
}
