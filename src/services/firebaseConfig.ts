/**
 * src/services/firebaseConfig.ts — L13
 *
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │  CONFIG FIREBASE — déjà renseignée pour le projet "chronochasseur".  │
 * └─────────────────────────────────────────────────────────────────────┘
 *
 * Pré-requis côté console Firebase (à faire une seule fois) :
 *
 *   1. Projet créé sur https://console.firebase.google.com (✓ fait).
 *   2. Authentication → onglet "Sign-in method" → activer **Anonyme**.
 *   3. Build → **Firestore Database** → "Créer une base de données" →
 *      mode "Test" (30 jours, ouvert en lecture/écriture pour démarrer) →
 *      région `eur3 (europe-west)` recommandée (ou la plus proche).
 *
 * Note de sécurité : la clé `apiKey` de Firebase est volontairement
 * publique — la sécurité réelle vient des règles Firestore côté serveur
 * (cf. étape F7 de la CHECKLIST). Donc pas de panique si ce fichier est
 * commité dans le repo.
 */

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  /** Optionnel — uniquement si tu actives Google Analytics. */
  measurementId?: string;
}

/**
 * Config web du projet Firebase "chronochasseur".
 * Récupérée depuis Firebase Console → ⚙ Paramètres du projet →
 * Général → Vos applications → ChronoChasseur (Web).
 */
export const WEB_CONFIG: FirebaseWebConfig = {
  apiKey:            'AIzaSyCm3nHigMev7tQi-GSsygh_1OrvPBIlwr8',
  authDomain:        'chronochasseur.firebaseapp.com',
  projectId:         'chronochasseur',
  storageBucket:     'chronochasseur.firebasestorage.app',
  messagingSenderId: '1069109599967',
  appId:             '1:1069109599967:web:2112fa9f74e81946e9536a',
  measurementId:     'G-XFY76WCV5Y',
};

/** True si l'utilisateur a renseigné une vraie config Firebase. */
export function isFirebaseConfigured(): boolean {
  return WEB_CONFIG.apiKey.length > 0 && WEB_CONFIG.projectId.length > 0;
}
