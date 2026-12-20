# Comptes en ligne : ce que tu dois faire dans la console Firebase

L'application est prête côté code (version 1.8.4). Les joueurs commencent en **invité** : leur progression reste sur le téléphone. Depuis **Réglages → Compte & sauvegarde** (ou l'icône de profil, en haut à droite de l'accueil), ils peuvent :

- **Créer un compte** (Google et/ou e-mail). La progression d'invité est conservée et reliée au compte, avec le même identifiant, donc rien n'est perdu.
- **Se connecter à un compte existant** (nouveau téléphone, réinstallation). La progression du compte et celle du téléphone sont réunies, sans doublon.
- **Relier la deuxième méthode** (Google + e-mail sur le même compte), se déconnecter ou supprimer le compte.

Ensuite, la sauvegarde est automatique après chaque partie, et une synchronisation a lieu à chaque ouverture de l'app.

Tout se passe sur <https://console.firebase.google.com>, projet **chronochasseur**.

---

## Étape 1 — Activer la connexion par e-mail (2 minutes)

1. Menu de gauche **Créer** (*Build*) → **Authentication** → onglet **Sign-in method**.
2. Clique sur **Adresse e-mail/Mot de passe** (*Email/Password*).
3. Active le premier interrupteur (**Adresse e-mail/Mot de passe**). Laisse « Lien par e-mail » désactivé.
4. **Enregistrer**.

À ce stade, la création de compte par e-mail fonctionne déjà dans l'app.

## Étape 2 — Vérifier que la connexion anonyme est active

Même page, ligne **Anonyme** : elle doit être **Activé**. C'est elle qui crée le compte « invité » de chaque joueur.

## Étape 3 — Activer la connexion Google

1. Même page **Sign-in method** → **Ajouter un fournisseur** → **Google**.
2. Active l'interrupteur, choisis ton adresse e-mail comme « adresse e-mail d'assistance du projet », puis **Enregistrer**.
3. Rouvre la ligne **Google** et déplie **Configuration du SDK Web**. Copie l'**ID client Web** (il se termine par `.apps.googleusercontent.com`).
4. **Envoie-moi cet ID client Web** : je le place dans `src/services/firebaseConfig.ts` (`GOOGLE_WEB_CLIENT_ID`) et je recompile. Tant qu'il est vide, le bouton « Continuer avec Google » est simplement masqué.

## Étape 4 — Déclarer l'application Android et son empreinte (obligatoire pour Google)

1. Clique sur l'**icône engrenage** en haut à gauche → **Paramètres du projet** → onglet **Général**.
2. Dans « Vos applications », clique sur **Ajouter une application** → icône **Android**.
3. **Nom du package Android** : `com.philippetankoy.chronochasseur`
4. **Surnom** : `Chrono-Chasseur Android`
5. **Certificat de signature SHA-1** :
   ```
   26:21:94:FF:4D:2D:79:E2:1E:99:72:8E:8F:DC:35:C3:99:A4:33:CA
   ```
6. **Enregistrer l'application**. Tu peux passer les étapes « télécharger google-services.json » et « ajouter le SDK » (inutiles ici), jusqu'à **Accéder à la console**.
7. Dans la fiche de cette nouvelle app Android, clique sur **Ajouter une empreinte** et ajoute aussi le SHA-256 :
   ```
   2B:D4:2F:71:82:E6:6D:AB:96:54:00:42:CA:3B:37:09:6F:3F:41:6B:46:C3:C0:02:4E:48:B8:00:3F:59:37:53
   ```

Ces empreintes correspondent à ta clé de signature (`credentials/android/keystore.jks`). Si un jour l'app est publiée sur le Play Store avec la « signature d'application Google Play », il faudra ajouter aussi l'empreinte SHA-1 affichée dans la Play Console (Configuration → Intégrité de l'application).

## Étape 5 — Publier les nouvelles règles de sécurité

1. **Firestore Database** → onglet **Règles**.
2. Remplace tout le contenu par celui du fichier [`firestore.rules`](../firestore.rules) du projet (il contient maintenant les salons multijoueur **et** les sauvegardes de comptes).
3. **Publier**.

Avec ces règles, chaque joueur connecté ne peut lire et écrire que sa propre sauvegarde ; les invités n'y ont pas accès.

> **1.13.0** : le fichier `firestore.rules` a encore changé (défi du jour, classement, signalements). À republier une fois.
>
> **Mises à jour 1.8.4 → 1.9.0** : le fichier `firestore.rules` a changé (réglages, sécurité des salons, campagne). Si tu as déjà fait cette étape, refais-la une fois avec le nouveau contenu. En attendant, tout fonctionne, sauf la sauvegarde des réglages.

## Étape 6 (facultatif) — Personnaliser l'e-mail « Mot de passe oublié »

**Authentication** → onglet **Modèles** (*Templates*) → **Réinitialisation du mot de passe** :

- l'app envoie déjà l'e-mail dans la langue du joueur (fr, en, es, zh ou tr) ;
- tu peux modifier le **nom de l'expéditeur** (par exemple « Chrono-Chasseur ») et l'**objet** pour garder la patte de l'app.

## Étape 7 (facultatif) — Supprimer automatiquement les salons abandonnés

Chaque salon multijoueur porte une date d'expiration (champ `expiresAt`, 24 h après sa création). Cette étape demande à Firebase d'effacer tout seul les salons expirés, pour que la base ne se remplisse pas de vieux salons.

1. Menu de gauche → **Firestore Database**.
2. En haut, onglet **TTL** (parfois nommé « Durée de vie » ; s'il n'apparaît pas, cherche-le dans le menu `⋮` ou « Plus » des onglets).
3. **Créer une règle** (*Create policy*).
4. Remplis exactement :
   - **Groupe de collections** (*Collection group*) : `rooms`
   - **Champ d'horodatage** (*Timestamp field*) : `expiresAt`
5. **Créer**. L'état passe à « Création… », puis « Actif » après quelques minutes.

Rien d'autre à écrire. La suppression a lieu en général dans les 24 h qui suivent l'expiration.

---

## Ensuite

Quand les étapes 1 à 5 sont faites, envoie-moi l'**ID client Web** (étape 3). Je l'intègre, je recompile et je dépose le nouvel APK dans `G:\Mon Drive\chrono chasseur app\APK`.

## Bon à savoir

- **Coût** : le forfait gratuit de Firebase (Spark) suffit largement. Une sauvegarde pèse quelques dizaines de kilo-octets par joueur.
- **Ce qui est sauvegardé** : parties et scores, historique des placements, révisions, badges, défis du jour, expérience, et les **réglages de jeu** (thème clair ou sombre, décor de l'accueil, langue, sons, vibrations, animations réduites, pseudo multijoueur, répartition des ères, dernier pays choisi, heure du rappel). Si tu changes un réglage sur deux téléphones, c'est le changement le plus récent qui l'emporte.
- **Ce qui reste propre à chaque téléphone** : l'activation du rappel quotidien (elle dépend de l'autorisation de notifications du téléphone), le tutoriel, et les événements Wikipédia téléchargés, qui se re-téléchargent tout seuls.
- **Suppression de compte** : disponible dans l'app (exigence du Play Store). Elle efface le compte et sa sauvegarde en ligne.
