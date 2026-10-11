/**
 * Comptes joueurs (Firebase Authentication).
 *
 * Tout joueur commence en « invité » (compte anonyme, créé automatiquement).
 * Il peut ensuite, à tout moment :
 *   - CRÉER un compte (e-mail ou Google) : l'invité est « relié » au nouveau
 *     moyen de connexion → même identifiant, rien n'est perdu, et la
 *     progression du téléphone est envoyée en ligne ;
 *   - se CONNECTER à un compte existant (autre téléphone, réinstallation) :
 *     la progression du compte est fusionnée avec celle du téléphone ;
 *   - AJOUTER le second moyen de connexion (Google + e-mail sur le même compte).
 */
import {
  EmailAuthProvider, GoogleAuthProvider, User,
  linkWithCredential, signInWithCredential, signInWithEmailAndPassword,
  sendPasswordResetEmail, signOut as fbSignOut, deleteUser,
} from 'firebase/auth';
import { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } from '@react-native-google-signin/google-signin';
import { initFirebase, ensureAnonymousAuth, getCurrentUser } from './firebaseClient';
import { GOOGLE_WEB_CLIENT_ID, isGoogleSignInConfigured } from './firebaseConfig';
import { syncNow, deleteCloudData } from './cloudSyncService';
import { getLanguagePref } from './settingsService';

export interface AccountInfo {
  uid: string | null;
  isGuest: boolean;
  email: string | null;
  hasGoogle: boolean;
  hasPassword: boolean;
}

/** Codes d'erreur renvoyés à l'interface (traduits via `account.errors.*`). */
export type AccountError =
  | 'cancelled' | 'email-in-use' | 'invalid-email' | 'weak-password' | 'wrong-credentials'
  | 'network' | 'too-many-requests' | 'recent-login' | 'google-unavailable' | 'not-ready'
  | 'not-enabled' | 'unknown';

export class AccountServiceError extends Error {
  constructor(public code: AccountError) { super(code); }
}

function mapError(err: any): AccountServiceError {
  if (err instanceof AccountServiceError) return err;
  const code: string = err?.code ?? '';
  if (isErrorWithCode(err) && err.code === statusCodes.SIGN_IN_CANCELLED) return new AccountServiceError('cancelled');
  if (isErrorWithCode(err) && err.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) return new AccountServiceError('google-unavailable');
  switch (code) {
    case 'auth/email-already-in-use':
    case 'auth/credential-already-in-use':
    case 'auth/provider-already-linked': return new AccountServiceError('email-in-use');
    case 'auth/invalid-email': return new AccountServiceError('invalid-email');
    case 'auth/weak-password': return new AccountServiceError('weak-password');
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found': return new AccountServiceError('wrong-credentials');
    case 'auth/network-request-failed': return new AccountServiceError('network');
    case 'auth/too-many-requests': return new AccountServiceError('too-many-requests');
    case 'auth/requires-recent-login': return new AccountServiceError('recent-login');
    case 'auth/operation-not-allowed':
    case 'auth/admin-restricted-operation': return new AccountServiceError('not-enabled');
    default:
      console.warn('[account] erreur non gérée', code || err);
      return new AccountServiceError('unknown');
  }
}

export function describeAccount(user: User | null = getCurrentUser()): AccountInfo {
  const providers = user?.providerData.map((p) => p.providerId) ?? [];
  return {
    uid: user?.uid ?? null,
    isGuest: !user || user.isAnonymous,
    email: user?.email ?? user?.providerData.find((p) => p.email)?.email ?? null,
    hasGoogle: providers.includes('google.com'),
    hasPassword: providers.includes('password'),
  };
}

async function requireUser(): Promise<User> {
  const fb = await initFirebase();
  if (!fb) throw new AccountServiceError('not-ready');
  await ensureAnonymousAuth();
  const user = fb.auth.currentUser;
  if (!user) throw new AccountServiceError('not-ready');
  return user;
}

/** Après toute connexion / liaison : on réunit la progression du compte et du téléphone. */
async function afterSignIn(): Promise<AccountInfo> {
  await syncNow().catch(() => false);
  return describeAccount();
}

// ===== E-mail =====

/**
 * Crée un compte e-mail à partir de la session actuelle (invité ou compte
 * Google) : le compte garde le même identifiant et toute la progression.
 */
export async function createEmailAccount(email: string, password: string): Promise<AccountInfo> {
  try {
    const user = await requireUser();
    await linkWithCredential(user, EmailAuthProvider.credential(email.trim(), password));
    return await afterSignIn();
  } catch (err) {
    throw mapError(err);
  }
}

/** Se connecte à un compte e-mail existant ; la progression locale y est fusionnée. */
export async function signInWithEmail(email: string, password: string): Promise<AccountInfo> {
  try {
    const fb = await initFirebase();
    if (!fb) throw new AccountServiceError('not-ready');
    await signInWithEmailAndPassword(fb.auth, email.trim(), password);
    return await afterSignIn();
  } catch (err) {
    throw mapError(err);
  }
}

export async function sendPasswordReset(email: string): Promise<void> {
  try {
    const fb = await initFirebase();
    if (!fb) throw new AccountServiceError('not-ready');
    // L'e-mail de réinitialisation est envoyé dans la langue du joueur.
    fb.auth.languageCode = getLanguagePref();
    await sendPasswordResetEmail(fb.auth, email.trim());
  } catch (err) {
    throw mapError(err);
  }
}

// ===== Google =====

let googleConfigured = false;
function configureGoogle() {
  if (googleConfigured) return;
  GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });
  googleConfigured = true;
}

export function isGoogleAvailable(): boolean {
  return isGoogleSignInConfigured();
}

/**
 * « Continuer avec Google » :
 *   - invité ou compte e-mail sans Google → on RELIE Google au compte actuel ;
 *   - ce compte Google existe déjà ailleurs → on s'y CONNECTE et on fusionne.
 */
export async function continueWithGoogle(): Promise<AccountInfo> {
  if (!isGoogleSignInConfigured()) throw new AccountServiceError('google-unavailable');
  try {
    configureGoogle();
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (!isSuccessResponse(res) || !res.data.idToken) throw new AccountServiceError('cancelled');
    const credential = GoogleAuthProvider.credential(res.data.idToken);

    const fb = await initFirebase();
    if (!fb) throw new AccountServiceError('not-ready');
    const user = await requireUser();
    const info = describeAccount(user);

    if (!info.hasGoogle) {
      try {
        await linkWithCredential(user, credential);
        return await afterSignIn();
      } catch (err: any) {
        if (err?.code !== 'auth/credential-already-in-use') throw err;
        // Ce compte Google est déjà un compte Chrono-Chasseur : on s'y connecte.
      }
    }
    await signInWithCredential(fb.auth, credential);
    return await afterSignIn();
  } catch (err) {
    throw mapError(err);
  }
}

// ===== Déconnexion / suppression =====

/**
 * Déconnexion : la progression reste sur ce téléphone, et une nouvelle
 * session invité est ouverte (pour le multijoueur).
 */
export async function signOutAccount(): Promise<void> {
  const fb = await initFirebase();
  if (!fb) return;
  try { if (googleConfigured) await GoogleSignin.signOut(); } catch {}
  await fbSignOut(fb.auth);
  await ensureAnonymousAuth();
}

/** Supprime le compte et sa sauvegarde en ligne (la progression locale reste). */
export async function deleteAccount(): Promise<void> {
  try {
    const user = await requireUser();
    if (user.isAnonymous) return;
    await deleteCloudData();
    await deleteUser(user);
    await ensureAnonymousAuth();
  } catch (err) {
    throw mapError(err);
  }
}
