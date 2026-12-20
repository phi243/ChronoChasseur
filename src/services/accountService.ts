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
  sendPasswordResetEmail, signOut as fbSignOut, deleteUser, reauthenticateWithCredential,
  AuthCredential, sendEmailVerification, reload,
} from 'firebase/auth';
import { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } from '@react-native-google-signin/google-signin';
import { initFirebase, ensureAnonymousAuth, getCurrentUser, notifyAccountChanged } from './firebaseClient';
import { GOOGLE_WEB_CLIENT_ID, isGoogleSignInConfigured } from './firebaseConfig';
import { syncNow, deleteCloudData } from './cloudSyncService';
import { getLanguagePref, eraseLocalPersonalData } from './settingsService';
import { withTimeout } from '../utils/async';

export interface AccountInfo {
  uid: string | null;
  isGuest: boolean;
  email: string | null;
  hasGoogle: boolean;
  hasPassword: boolean;
  /** Adresse confirmée (toujours vrai avec Google). */
  emailVerified: boolean;
  /** Après une connexion : la progression a-t-elle pu être réunie tout de suite ? */
  synced?: boolean;
}

/** Codes d'erreur renvoyés à l'interface (traduits via `account.errors.*`). */
export type AccountError =
  | 'cancelled' | 'email-in-use' | 'invalid-email' | 'weak-password' | 'wrong-credentials'
  | 'network' | 'too-many-requests' | 'recent-login' | 'google-unavailable' | 'not-ready'
  | 'not-enabled' | 'google-other-account' | 'unknown';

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
      // Seulement le code : jamais le message (il peut contenir l'adresse e-mail).
      console.warn('[account] erreur non gérée', code || err?.name || 'inconnue');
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
    emailVerified: !!user?.emailVerified || providers.includes('google.com'),
  };
}

/** Relit l'état du compte sur le serveur (ex. : adresse vérifiée entre-temps). */
export async function reloadAccount(): Promise<AccountInfo> {
  const user = getCurrentUser();
  if (user && !user.isAnonymous) {
    try { await reload(user); } catch {}
  }
  return describeAccount();
}

/** Envoie (ou renvoie) l'e-mail de vérification, dans la langue du joueur. */
export async function sendVerificationEmail(): Promise<void> {
  try {
    const fb = await initFirebase();
    const user = getCurrentUser();
    if (!fb || !user || user.isAnonymous || !user.email) throw new AccountServiceError('not-ready');
    fb.auth.languageCode = getLanguagePref();
    await sendEmailVerification(user);
  } catch (err) {
    throw mapError(err);
  }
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
  notifyAccountChanged();
  const synced = await syncNow().catch(() => false);
  return { ...describeAccount(), synced };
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
    // Vérifie que l'adresse appartient bien au joueur (sans bloquer le jeu).
    sendVerificationEmail().catch(() => {});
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

/** Ouvre le choix du compte Google et renvoie l'identifiant Firebase correspondant. */
async function getGoogleCredential(): Promise<AuthCredential> {
  configureGoogle();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const res = await GoogleSignin.signIn();
  if (!isSuccessResponse(res) || !res.data.idToken) throw new AccountServiceError('cancelled');
  return GoogleAuthProvider.credential(res.data.idToken);
}

/**
 * « Continuer avec Google » :
 *   - invité → on RELIE Google au compte invité ; si ce compte Google existe
 *     déjà (autre téléphone), on s'y CONNECTE et la progression est fusionnée ;
 *   - compte e-mail sans Google → on RELIE Google. Si ce compte Google
 *     appartient déjà à un AUTRE compte Chrono-Chasseur, on refuse plutôt que
 *     de changer de compte sans prévenir.
 */
export async function continueWithGoogle(): Promise<AccountInfo> {
  if (!isGoogleSignInConfigured()) throw new AccountServiceError('google-unavailable');
  try {
    const credential = await getGoogleCredential();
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
        if (!info.isGuest) throw new AccountServiceError('google-other-account');
        // Invité : ce compte Google est déjà un compte Chrono-Chasseur, on s'y connecte.
      }
    }
    await signInWithCredential(fb.auth, credential);
    return await afterSignIn();
  } catch (err) {
    throw mapError(err);
  }
}

/** Résultat de l'ajout d'un mot de passe à un compte Google. */
export type AddPasswordResult = 'linked' | 'email-sent';

/**
 * Compte Google → permet AUSSI la connexion « e-mail + mot de passe » avec la
 * MÊME adresse (utile sur un appareil sans compte Google).
 *   - cas normal : le mot de passe est ajouté au compte ;
 *   - connexion trop ancienne : on redemande Google, puis on réessaie ;
 *   - si Firebase refuse malgré tout : on envoie un e-mail pour créer le mot
 *     de passe (même compte, même progression).
 */
export async function addPasswordToAccount(password: string): Promise<AddPasswordResult> {
  try {
    const fb = await initFirebase();
    if (!fb) throw new AccountServiceError('not-ready');
    const user = await requireUser();
    const info = describeAccount(user);
    if (!info.email) throw new AccountServiceError('invalid-email');
    const credential = EmailAuthProvider.credential(info.email, password);
    try {
      await linkWithCredential(user, credential);
    } catch (err: any) {
      const code: string = err?.code ?? '';
      if (code === 'auth/requires-recent-login' && info.hasGoogle) {
        await reauthenticateWithCredential(user, await getGoogleCredential());
        await linkWithCredential(user, credential);
      } else if (code === 'auth/email-already-in-use' || code === 'auth/credential-already-in-use') {
        fb.auth.languageCode = getLanguagePref();
        await sendPasswordResetEmail(fb.auth, info.email);
        return 'email-sent';
      } else {
        throw err;
      }
    }
    await afterSignIn();
    return 'linked';
  } catch (err) {
    throw mapError(err);
  }
}

// ===== Déconnexion / suppression =====

/**
 * Déconnexion : la progression reste sur ce téléphone, et une nouvelle
 * session invité est ouverte (pour le multijoueur).
 */
export async function signOutAccount(eraseThisPhone = false): Promise<void> {
  const fb = await initFirebase();
  if (!fb) return;
  // Avant d'effacer ce téléphone, tout doit être sur le compte : sans réseau,
  // on s'arrête là plutôt que de perdre les dernières parties.
  if (eraseThisPhone && !(await withTimeout(syncNow(), 20000, false))) {
    throw new AccountServiceError('network');
  }
  try { if (googleConfigured) await GoogleSignin.signOut(); } catch {}
  await fbSignOut(fb.auth);
  // Effacement APRÈS la déconnexion : aucune sauvegarde ne peut envoyer
  // une progression vide vers le compte.
  if (eraseThisPhone) await eraseLocalPersonalData();
  await ensureAnonymousAuth();
  notifyAccountChanged();
}

/**
 * Supprime le compte et sa sauvegarde en ligne (la progression locale reste).
 * Firebase exige une connexion récente : on la redemande TOUJOURS avant
 * d'effacer quoi que ce soit (mot de passe, ou Google). Un refus ou un mauvais
 * mot de passe laisse donc le compte et sa sauvegarde intacts.
 */
export async function deleteAccount(password?: string): Promise<void> {
  try {
    const user = await requireUser();
    if (user.isAnonymous) return;
    const info = describeAccount(user);
    if (password && info.email) {
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(info.email, password));
    } else if (info.hasGoogle) {
      await reauthenticateWithCredential(user, await getGoogleCredential());
    } else {
      throw new AccountServiceError('recent-login');
    }
    await deleteCloudData();
    await deleteUser(user);
    await ensureAnonymousAuth();
    notifyAccountChanged();
  } catch (err) {
    throw mapError(err);
  }
}
