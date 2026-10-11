/**
 * src/services/firebaseClient.ts — L13
 *
 * Encapsule l'initialisation du SDK Firebase (Web modular) :
 *   - `initializeApp` une seule fois au démarrage
 *   - `initializeAuth` avec persistance RN via AsyncStorage
 *   - `initializeFirestore` avec long-polling auto (React Native ne
 *     supporte pas le streaming gRPC du Web)
 *   - `signInAnonymously` pour avoir un UID stable dans la session
 *
 * Si `WEB_CONFIG.apiKey` est vide, `initFirebase()` ne fait rien et
 * `getFirebase()` retourne `null`. Le multijoueur affiche alors un
 * écran "Configuration manquante" — pas de crash. Tout le reste de
 * l'app (solo, stats, badges…) continue de fonctionner normalement.
 */

import { FirebaseApp, initializeApp, getApps } from 'firebase/app';
import {
  Auth, initializeAuth, Persistence,
  signInAnonymously, onAuthStateChanged, User,
} from 'firebase/auth';
import {
  Firestore, initializeFirestore, getFirestore,
} from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { WEB_CONFIG, isFirebaseConfigured } from './firebaseConfig';

// `getReactNativePersistence` n'existe que dans la version React Native du SDK
// (résolue par Metro) ; les types publics de `firebase/auth` ne la déclarent pas.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { getReactNativePersistence } = require('firebase/auth') as {
  getReactNativePersistence: (storage: typeof AsyncStorage) => Persistence;
};

interface FirebaseHandles {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

let handles: FirebaseHandles | null = null;
let initPromise: Promise<FirebaseHandles | null> | null = null;
let currentUser: User | null = null;
let lastError: string | null = null;

/**
 * Initialise Firebase au premier appel (idempotent). À appeler depuis
 * App.tsx au démarrage. Retourne `null` si la config est vide.
 */
export function initFirebase(): Promise<FirebaseHandles | null> {
  if (handles) return Promise.resolve(handles);
  if (initPromise) return initPromise;
  if (!isFirebaseConfigured()) {
    lastError = 'config-missing';
    return Promise.resolve(null);
  }

  initPromise = (async () => {
    try {
      const app = getApps().length > 0 ? getApps()[0]! : initializeApp(WEB_CONFIG);

      // initializeAuth ne peut être appelé qu'une fois ; si l'app est rechargée
      // par Metro on tombe sur `getAuth(app)` via le try/catch.
      let auth: Auth;
      try {
        auth = initializeAuth(app, {
          persistence: getReactNativePersistence(AsyncStorage),
        });
      } catch {
        // Déjà initialisé (HMR) — on récupère silencieusement.
        const { getAuth } = await import('firebase/auth');
        auth = getAuth(app);
      }

      // Firestore en mode long-polling — obligatoire en React Native
      // (sinon les `onSnapshot` plantent silencieusement).
      let db: Firestore;
      try {
        db = initializeFirestore(app, {
          experimentalForceLongPolling: true,
        });
      } catch {
        db = getFirestore(app);
      }

      onAuthStateChanged(auth, (u) => { currentUser = u; });

      handles = { app, auth, db };
      lastError = null;
      return handles;
    } catch (err: any) {
      lastError = (err && err.message) || String(err);
      handles = null;
      return null;
    }
  })();

  return initPromise;
}

/** Retourne les handles si Firebase est prêt, sinon null. */
export function getFirebase(): FirebaseHandles | null {
  return handles;
}

/** Dernière erreur d'initialisation Firebase (string lisible). */
export function getFirebaseError(): string | null {
  return lastError;
}

/** True si Firebase est prêt à servir des requêtes. */
export function isFirebaseReady(): boolean {
  return handles !== null;
}

/**
 * Garantit qu'on a une session anonyme valide avant d'écrire dans
 * Firestore. Idempotent — si déjà connecté, retourne immédiatement.
 */
export async function ensureAnonymousAuth(): Promise<string | null> {
  const h = await initFirebase();
  if (!h) return null;
  // Attend la restauration de la session enregistrée : sinon on créerait un
  // nouvel utilisateur anonyme par-dessus un compte Google / e-mail relié.
  try { await h.auth.authStateReady(); } catch {}
  currentUser = h.auth.currentUser;
  if (currentUser?.uid) return currentUser.uid;
  try {
    const cred = await signInAnonymously(h.auth);
    currentUser = cred.user;
    return cred.user.uid;
  } catch (err: any) {
    lastError = (err && err.message) || String(err);
    return null;
  }
}

/** UID de l'utilisateur courant (anonyme ou relié), ou null s'il n'est pas connecté. */
export function getCurrentUid(): string | null {
  return currentUser?.uid ?? null;
}

/** Utilisateur Firebase courant (après `ensureAnonymousAuth`). */
export function getCurrentUser(): User | null {
  return handles?.auth.currentUser ?? currentUser;
}

const linkListeners = new Set<(user: User | null) => void>();

/**
 * À appeler après une LIAISON (invité → Google / e-mail, ajout d'un moyen de
 * connexion) : l'identifiant ne change pas, donc Firebase ne prévient pas
 * `onAuthStateChanged` ; on prévient nous-mêmes les écrans abonnés.
 */
export function notifyAccountChanged(): void {
  const u = getCurrentUser();
  linkListeners.forEach((cb) => { try { cb(u); } catch {} });
}

/** Abonnement aux changements de compte (connexion, liaison, déconnexion). */
export function subscribeAuth(cb: (user: User | null) => void): () => void {
  linkListeners.add(cb);
  const unsubFb = handles ? onAuthStateChanged(handles.auth, (u) => { currentUser = u; cb(u); }) : () => {};
  return () => { linkListeners.delete(cb); unsubFb(); };
}
