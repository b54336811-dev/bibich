import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  inMemoryPersistence,
  type Auth,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const ADMIN_EMAIL = 'b54336811@gmail.com';

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

function createFirebaseAuth(): Auth {
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = createFirebaseAuth();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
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
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function logFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

export const BLUEPRINT_LIMITS = {
  idRegex: /^[a-zA-Z0-9_-]{1,128}$/,
  roomCodeRegex: /^[A-Z0-9]{4,8}$/,
  usernameMin: 3,
  usernameMax: 32,
  displayNameMax: 40,
  bioMax: 240,
  urlMax: 500,
  dmTextMax: 500,
  postTitleMax: 120,
  postTextMax: 2000,
  postCaptionMax: 500,
  postImagesMax: 6,
  postDurationMax: 305,
  commentTextMax: 500,
  notificationTextMax: 240,
  reportReasonMin: 3,
  reportReasonMax: 300,
  roomChatTextMax: 240,
  roomServerNameMax: 48,
  roomMaxPlayers: 8,
} as const;

export function isFirebaseAdminUser(): boolean {
  const u = auth.currentUser;
  return Boolean(u && u.emailVerified && u.email === ADMIN_EMAIL);
}

export function deterministicPairId(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

export function sanitizeIdSegment(raw: string, fallback = 'user'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  return cleaned || fallback;
}

export function validateSafeMediaUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > BLUEPRINT_LIMITS.urlMax) return undefined;
  if (trimmed.startsWith('data:')) return undefined;
  if (trimmed.startsWith('/') || /^https?:\/\//i.test(trimmed)) return trimmed;
  return undefined;
}

let connectionTested = false;

export async function testConnection(): Promise<boolean> {
  if (connectionTested) return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration. Client appears offline.');
    }
    return false;
  }
}

export const OFFICIAL_APP_URL =
  'https://ais-pre-4o3fiufkzbml3npjcgrt2h-1038197284004.europe-west2.run.app';

let cachedDomainAuthorized: boolean | null = null;
let domainCheckPromise: Promise<boolean | null> | null = null;

export function checkCurrentDomainAuthorized(): Promise<boolean | null> {
  if (typeof window === 'undefined') return Promise.resolve(true);
  if (cachedDomainAuthorized !== null) return Promise.resolve(cachedDomainAuthorized);
  if (domainCheckPromise) return domainCheckPromise;

  const currentHost = window.location.hostname.toLowerCase();
  if (!currentHost) {
    cachedDomainAuthorized = false;
    return Promise.resolve(false);
  }

  domainCheckPromise = (async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(
        `https://identitytoolkit.googleapis.com/v1/projects?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
        { signal: controller.signal }
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { authorizedDomains?: unknown };
      if (!Array.isArray(data.authorizedDomains) || data.authorizedDomains.length === 0) {
        return null;
      }
      const allowed = data.authorizedDomains.some((d) => {
        if (typeof d !== 'string') return false;
        const lower = d.toLowerCase();
        return currentHost === lower || currentHost.endsWith(`.${lower}`);
      });
      cachedDomainAuthorized = allowed;
      return allowed;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timer);
      domainCheckPromise = null;
    }
  })();

  return domainCheckPromise;
}

void testConnection();
if (typeof window !== 'undefined') {
  void checkCurrentDomainAuthorized();
}
