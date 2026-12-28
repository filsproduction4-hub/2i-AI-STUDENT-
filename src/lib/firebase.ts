import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { Conversation, TeacherUser } from '../types';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// Keep Firebase session across page refreshes securely in browser persistence
void setPersistence(auth, browserLocalPersistence).catch(() => {});

const PRIMARY_ADMIN_EMAIL_UI = 'tanetyf@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function mapFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  const msg = err instanceof Error ? err.message : String(err);

  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found' || msg.includes('invalid-credential')) {
    return 'Adresse e-mail ou mot de passe incorrect.';
  }
  if (code === 'auth/email-already-in-use' || msg.includes('email-already-in-use')) {
    return 'Un compte existe déjà avec cette adresse e-mail. Connecte-toi ou utilise « Mot de passe oublié ? ».';
  }
  if (code === 'auth/weak-password' || msg.includes('weak-password')) {
    return 'Le mot de passe est trop faible (au moins 8 caractères recommandés).';
  }
  if (code === 'auth/invalid-email' || msg.includes('invalid-email')) {
    return 'Adresse e-mail invalide.';
  }
  if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
    return 'Ce mode de connexion n’est pas encore activé dans Firebase Authentication (Console Firebase → Authentication → Mode de connexion).';
  }
  if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
    return 'Ce domaine n’est pas encore autorisé dans Firebase Authentication. Ajoute-le dans la console Firebase puis réessaie.';
  }
  if (code === 'auth/too-many-requests' || msg.includes('too-many-requests')) {
    return 'Trop de tentatives récentes. Patiente quelques minutes avant de réessayer.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || msg.includes('popup-closed-by-user')) {
    return 'Connexion Google annulée.';
  }
  if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
    return 'La fenêtre Google a été bloquée par le navigateur. Autorise les fenêtres pop-up et réessaie.';
  }
  if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
    return 'Impossible de contacter le service d’authentification. Vérifie ta connexion Internet.';
  }
  if (code === 'auth/user-disabled' || msg.includes('user-disabled')) {
    return 'Ce compte a été désactivé. Contacte l’administrateur.';
  }
  return msg || 'Authentification impossible pour le moment.';
}

export interface FirebaseAuthPayload {
  idToken: string;
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  provider: 'google' | 'local';
  photoURL: string | null;
}

export async function signInWithGooglePopup(): Promise<FirebaseAuthPayload> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const credential = await signInWithPopup(auth, provider);
  const user = credential.user;
  const idToken = await user.getIdToken(true);
  if (!user.email) {
    throw new Error('Le compte Google sélectionné ne fournit pas d’adresse e-mail.');
  }
  return {
    idToken,
    uid: user.uid,
    email: user.email,
    displayName: user.displayName || user.email.split('@')[0] || 'Étudiant',
    emailVerified: user.emailVerified,
    provider: 'google',
    photoURL: user.photoURL,
  };
}

export async function signInWithEmailPasswordFirebase(
  email: string,
  password: string,
): Promise<FirebaseAuthPayload> {
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  const user = credential.user;
  const idToken = await user.getIdToken(true);
  return {
    idToken,
    uid: user.uid,
    email: user.email || email.trim(),
    displayName: user.displayName || (user.email || email).split('@')[0] || 'Étudiant',
    emailVerified: user.emailVerified,
    provider: 'local',
    photoURL: user.photoURL,
  };
}

export async function registerWithEmailPasswordFirebase(
  email: string,
  password: string,
  fullName: string,
): Promise<FirebaseAuthPayload> {
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const user = credential.user;
  const cleanName = fullName.trim().slice(0, 120);
  if (cleanName) {
    await updateProfile(user, { displayName: cleanName }).catch(() => {});
  }
  const idToken = await user.getIdToken(true);
  return {
    idToken,
    uid: user.uid,
    email: user.email || email.trim(),
    displayName: cleanName || user.displayName || email.split('@')[0] || 'Étudiant',
    emailVerified: user.emailVerified,
    provider: 'local',
    photoURL: user.photoURL,
  };
}

export async function sendPasswordResetFirebase(email: string): Promise<void> {
  const clean = email.trim();
  if (!clean) {
    throw new Error('Saisis ton adresse e-mail avant de demander une réinitialisation.');
  }
  await sendPasswordResetEmail(auth, clean);
}

export function subscribeFirebaseAuthState(
  callback: (user: FirebaseUser | null) => void,
): () => void {
  return onAuthStateChanged(auth, callback);
}

/**
 * Safe client-side profile representation used ONLY when the Express API is
 * unavailable (e.g., static Cloudflare Pages/Workers deployment without backend).
 * Admin panel UI flag strictly requires BOTH exact email AND verified email;
 * real authorization is always enforced by Firestore rules and/or backend API.
 */
export function buildClientUserFromFirebase(
  fbUser: { uid: string; email: string | null; displayName: string | null; emailVerified: boolean; providerData?: Array<{ providerId?: string }> },
): TeacherUser {
  const email = (fbUser.email || '').trim().toLowerCase();
  const isVerifiedAdmin = email === PRIMARY_ADMIN_EMAIL_UI && fbUser.emailVerified;
  const isGoogle = Boolean(fbUser.providerData?.some((p) => p.providerId === 'google.com'));
  const nowIso = new Date().toISOString();
  return {
    id: fbUser.uid,
    email,
    fullName: (fbUser.displayName || email.split('@')[0] || 'Étudiant').slice(0, 120),
    role: isVerifiedAdmin ? 'admin_principal' : 'etudiant',
    domainIds: [],
    active: true,
    authProvider: isGoogle ? 'google' : 'local',
    canAccessAdminPanel: isVerifiedAdmin,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function signOutFirebaseQuietly(): Promise<void> {
  try {
    if (auth.currentUser) {
      await firebaseSignOut(auth);
    }
  } catch {
    // ignore sign-out errors
  }
}

export async function getCurrentFirebaseIdToken(): Promise<string | null> {
  try {
    if (!auth.currentUser) return null;
    return await auth.currentUser.getIdToken();
  } catch {
    return null;
  }
}

const profileSyncInFlight = new Map<string, Promise<void>>();
const ensuredProfileUids = new Set<string>();

export async function syncFirebaseProfileToFirestore(): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email || !user.emailVerified) return;

  const existingPromise = profileSyncInFlight.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const path = `users/${user.uid}`;
  const fullName = (user.displayName || user.email.split('@')[0] || 'Étudiant').trim().slice(0, 120) || 'Étudiant';
  const photoUrl = user.photoURL && user.photoURL.length <= 500 ? user.photoURL : undefined;

  const run = (async () => {
    try {
      const userRef = doc(db, 'users', user.uid);
      const snap = await getDoc(userRef);

      if (!snap.exists()) {
        const createPayload: Record<string, unknown> = {
          uid: user.uid,
          email: user.email,
          fullName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (photoUrl) {
          createPayload.photoUrl = photoUrl;
        }
        await setDoc(userRef, createPayload);
      } else {
        const existingData = snap.data() as Record<string, unknown>;
        const nameChanged = existingData.fullName !== fullName;
        const photoChanged = Boolean(photoUrl && existingData.photoUrl !== photoUrl);
        if (nameChanged || photoChanged) {
          const updatePayload: Record<string, unknown> = {
            fullName,
            updatedAt: serverTimestamp(),
          };
          if (photoUrl) {
            updatePayload.photoUrl = photoUrl;
          }
          await updateDoc(userRef, updatePayload);
        }
      }
      ensuredProfileUids.add(user.uid);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    } finally {
      profileSyncInFlight.delete(user.uid);
    }
  })();

  profileSyncInFlight.set(user.uid, run);
  return run;
}

export async function saveConversationToFirestore(conv: Conversation): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  // Ensure users/{uid} exists before writing subcollection (required by security rules)
  if (!ensuredProfileUids.has(user.uid)) {
    await syncFirebaseProfileToFirestore();
  }

  const safeId = conv.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  if (!safeId) return;

  const path = `users/${user.uid}/conversations/${safeId}`;
  const title = (conv.title || '').trim().slice(0, 160) || 'Nouvelle conversation';
  const messages = conv.messages.slice(-200).map((m) => ({
    id: String(m.id ?? ''),
    role: m.role === 'user' ? 'user' : 'assistant',
    content: (m.content || '').slice(0, 12000),
    createdAt: Number(m.createdAt ?? Date.now()),
  }));

  try {
    const convRef = doc(db, 'users', user.uid, 'conversations', safeId);
    const snap = await getDoc(convRef);
    if (!snap.exists()) {
      await setDoc(convRef, {
        id: safeId,
        ownerId: user.uid,
        title,
        messages,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(convRef, {
        title,
        messages,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: unknown }).toMillis === 'function') {
    return Number((val as { toMillis: () => number }).toMillis());
  }
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

export async function loadConversationsFromFirestore(): Promise<Conversation[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return [];
  const path = `users/${user.uid}/conversations`;
  try {
    const q = query(
      collection(db, 'users', user.uid, 'conversations'),
      where('ownerId', '==', user.uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const rawMsgs = Array.isArray(data.messages) ? data.messages : [];
      return {
        id: String(data.id ?? d.id),
        title: String(data.title ?? 'Conversation'),
        createdAt: timestampToMs(data.createdAt),
        updatedAt: timestampToMs(data.updatedAt),
        messages: rawMsgs.map((m: Record<string, unknown>) => ({
          id: String(m.id ?? ''),
          role: m.role === 'user' ? 'user' : 'assistant',
          content: String(m.content ?? ''),
          createdAt: Number(m.createdAt ?? Date.now()),
        })),
      } satisfies Conversation;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteConversationFromFirestore(convId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const safeId = convId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  const path = `users/${user.uid}/conversations/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'conversations', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
