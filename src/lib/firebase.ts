import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { Conversation } from '../types';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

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

export async function signInWithGooglePopup(): Promise<{
  idToken: string;
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
}> {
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
    photoURL: user.photoURL,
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

export async function syncFirebaseProfileToFirestore(): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email || !user.emailVerified) return;
  const path = `users/${user.uid}`;
  try {
    const payload: Record<string, unknown> = {
      uid: user.uid,
      email: user.email,
      fullName: (user.displayName || user.email.split('@')[0] || 'Étudiant').slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (user.photoURL && user.photoURL.length <= 500) {
      payload.photoUrl = user.photoURL;
    }
    await setDoc(doc(db, 'users', user.uid), payload, { merge: false }).catch(async () => {
      // Document may already exist; update mutable non-privileged fields only
      const updatePayload: Record<string, unknown> = {
        fullName: payload.fullName,
        updatedAt: serverTimestamp(),
      };
      if (payload.photoUrl) updatePayload.photoUrl = payload.photoUrl;
      await setDoc(doc(db, 'users', user.uid), updatePayload, { merge: true });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveConversationToFirestore(conv: Conversation): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const safeId = conv.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  const path = `users/${user.uid}/conversations/${safeId}`;
  const messages = conv.messages.slice(-200).map((m) => ({
    id: m.id,
    role: m.role,
    content: (m.content || '').slice(0, 12000),
    createdAt: m.createdAt,
  }));
  try {
    await setDoc(
      doc(db, 'users', user.uid, 'conversations', safeId),
      {
        id: safeId,
        ownerId: user.uid,
        title: (conv.title || 'Nouvelle conversation').slice(0, 160),
        messages,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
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
        createdAt: Date.now(),
        updatedAt: Date.now(),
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
