# Journal des versions — Chrono-Chasseur

## 2.1.0 (build 48)

Des jeux où l'on peut perdre. Plusieurs modes étaient impossibles à perdre ; les nouvelles règles ont été réglées en simulant des milliers de parties, du débutant à l'expert.

**Avant ou après ?**
- **3 vies** : une erreur coûte une vie et 5 secondes. Avant, une bonne réponse remettait presque toujours le chrono à une minute, et les erreurs n'avaient aucune conséquence.
- Le temps rendu diminue à chaque niveau : 20, 17, 14, 12 puis 10 secondes (au lieu de 30 ou 15).
- **On ne redescend plus de niveau.** Avant, une erreur ramenait aux paires les plus faciles.
- Le niveau est expliqué : « Niveau 2 sur 5, 100 à 299 ans d'écart », avec une barre qui se remplit jusqu'au suivant.
- Sur un seul siècle, les cinq niveaux sont adaptés à cent ans (avant, la difficulté ne montait pas).

**Marathon et Expert**
- **La marge d'erreur se resserre toutes les 5 fiches** : 100 ans, puis 80, 60, 40, 30, 20 et 10. Elle est affichée sur la fiche.
- Sur un seul siècle, elle part de 25 ans. Avant, il était impossible de s'y tromper de plus de 100 ans, donc de perdre.
- Marathon : 3 indices par partie. Illimités, ils suffisaient à ne jamais perdre.

**Sprint et Course en ligne**
- **Une erreur coûte 10 secondes** : répondre au hasard très vite rapportait plus que jouer.
- Sprint : 3 indices par partie. Si le temps s'épuise pendant qu'on lit une réponse, elle reste affichée.

**Défi du jour** : 2 indices. Illimités, ils battaient un bon joueur au classement. Un indice demandé reste compté si on quitte le défi.

**Campagne**
- Étapes « Avant ou après » : 7, 8 et 9 bonnes réponses sur 10 pour 1, 2 et 3 étoiles. Avec 5, répondre au hasard passait deux fois sur trois.
- Étapes « Reconnaissance » : un seul indice. Les étoiles déjà gagnées sont gardées.

**Construis ta frise à deux** : les deux cartes d'une manche valent autant. Le second joueur marquait toujours plus (420 points contre 360 sans une faute).

**Siècles bien écrits** : « 21st century », « 1er siècle » (au lieu de « 21th », « 1e »).

**Records** : ceux d'Avant ou après, du Marathon, de l'Expert et du Sprint repartent de zéro, car les anciens scores seraient imbattables. Les parties passées restent dans les statistiques.

## 2.0.0 (build 47)

Nouveau visage : chaque époque a son affiche, et l'histoire défile comme un paysage. Aucune fonctionnalité n'a été retirée.

**Le panorama**
- On date un événement en faisant **glisser le paysage** sous un repère, de l'Antiquité à aujourd'hui. La loupe (×4, ×12) ou un pincement étale la règle pour viser juste ; + et − changent d'une année.
- **La date exacte se tape toujours au clavier** : bouton « Saisir une date », visible en permanence, dans tous les jeux où l'on donne une année (seul, à deux, en ligne, jeux d'images).
- Après la réponse, les repères de chacun et la bonne date s'affichent ensemble sur la frise.

**Quatre onglets**
- **Accueil** : défi du jour, campagne, révision, dernière partie à rejouer en un toucher.
- **Jeux** : les huit jeux, rangés par ce qu'on y fait (trouver la date, comparer, regarder une image).
- **Collection** : les fiches découvertes, dans un tiroir par époque ou par pays, avec la recherche, les sceaux et les badges.
- **Moi** : niveau, statistiques, records et classement, compte, réglages, tutoriel.

**Lancer une partie**
- Un seul écran : avec qui (solo, à deux, en ligne) et avec quelles fiches (toutes, un thème, un siècle, un pays). Les derniers choix sont retenus, jeu par jeu.

**À ton goût**
- **Décor de l'accueil** au choix parmi les sept époques, ou un nouveau chaque jour (remplace les quatre couleurs et le parchemin).
- **Icône de l'application** au choix : montgolfière, fiche, sceau ou sablier (Moi, puis Réglages ; Android).

**Lisibilité**
- Plus aucun texte posé sur une image ou un paysage. Contraste mesuré d'au moins 4,5 pour 1 partout, en clair comme en sombre.
- Plus de texte minuscule ni de titres tout en capitales.
- Les descriptions qui répétaient le titre ont disparu (plus de 300 textes en moins par langue).

**Statistiques** : nouvel écart moyen par époque.

## 1.13.0 (build 46)

Version de fond : les 25 problèmes relevés par l'audit de décembre 2026 sont corrigés. L'apparence change peu ; la refonte visuelle viendra ensuite.

**Progression et données**
- **Sauvegarde en ligne protégée** : un téléphone ne peut remplacer la sauvegarde du compte qu'après l'avoir lue et fusionnée, et seulement si aucun autre téléphone ne l'a modifiée depuis. Une réinstallation ou une coupure réseau ne peuvent plus écraser une progression.
- **Démarrage** : l'appli ne se bloque plus si on la rouvre pendant un téléchargement (écritures en base mises en file).
- **Réinitialiser** dit exactement ce qui est effacé, et où (téléphone, ou téléphone et compte).
- **Supprimer un compte e-mail** demande le mot de passe avant d'effacer quoi que ce soit. « Effacer ce téléphone » vérifie d'abord que tout est sauvegardé.

**Défi du jour**
- Se reprend là où on l'a laissé (carte, score, série) ; plus de « Recommencer » après avoir vu les réponses.
- 7 faits arrivés **un même jour de l'année**, tirés directement de Wikipédia par chaque téléphone : tout le monde a le même défi, et aucun joueur ne peut imposer un texte ou un lien aux autres.
- Le score obtenu sans réseau est envoyé au classement dès que la connexion revient. Un score parfait n'est plus refusé.
- Le rappel ne sonne plus si le défi est déjà fait.

**Contenu**
- Les fiches livrées avec l'appli sont traduites en anglais, espagnol, turc et chinois ; 23 doublons retirés, 6 liens Wikipédia réparés, titres revus.
- Les titres des fiches Wikipédia disent ce qui s'est passé (« Création du Kominform ») au lieu du seul nom de la page (« Kominform »), sans phrase coupée.
- Les textes violents (massacres, attentats, exécutions) sont masqués par défaut, comme les images ; réglage commun « Contenu sensible ». Toujours masqués en ligne.

**Jeu**
- Une réponse hors limite ne rapporte plus de points ni de bonus de rapidité.
- La carte reste visible pendant le réglage de l'année ; une seule consigne à l'écran.
- « Lire la suite » apparaît toujours quand le texte est coupé, y compris avec un grand texte système.
- Révision et badges d'époque tiennent compte de la même tolérance que les points.

**Encyclopédie**
- Les fiches jamais jouées ne montrent plus leur date ni leur titre. Plus de « null ans ».
- S'ouvre et se filtre bien plus vite (une seule lecture, filtres en mémoire).

**En ligne**
- **Revanche** en un toucher, et récapitulatif carte par carte en fin de partie.
- Sans connexion, le message le dit clairement et propose de jouer hors connexion.
- Pseudos injurieux refusés ; bouton pour signaler un pseudo du classement ; pseudo par défaut dans la langue du joueur.

**Accessibilité et confort**
- Couleurs des modes et des catégories revues : lisibles en clair comme en sombre (contraste recommandé atteint pour les textes).
- Lecteur d'écran : les icônes ne sont plus lues comme des caractères étranges, tous les boutons sont annoncés comme tels.
- Écrans de démarrage et de chargement en sombre quand le thème est sombre.

## 1.12.1 (build 45)

- **Sauvegarde en ligne vraiment automatique** (compte relié) :
  - à chaque sortie d'écran, notamment en quittant une partie, qu'elle soit finie ou non ;
  - dès que l'appli passe en arrière-plan ou est fermée ;
  - rien n'est envoyé si la progression n'a pas changé (pas d'écritures inutiles).
- **Tirer l'accueil vers le bas** synchronise tout de suite : la progression jouée sur un autre appareil est récupérée, puis celle du téléphone est sauvegardée. En mode invité, un message rappelle qu'un compte est nécessaire.

## 1.12.0 (build 44)

- **Défi du jour : un classement en ligne**. Tous les joueurs d'une même langue reçoivent les mêmes 7 cartes ; le score s'inscrit une fois au classement du jour (Classements → Quotidien → « Aujourd'hui, en ligne »), avec son rang. Sans connexion, le défi reste local, comme avant.
- **Course en ligne** (nouveau mode, et « Sprint » à la carte en ligne) : 90 s, les mêmes cartes pour les deux joueurs, en même temps, chacun à son rythme. La progression et le score de l'adversaire s'affichent en direct.
- **Fini les parties en ligne bloquées** : quand l'adversaire ne joue plus depuis une minute, on peut passer son tour (0 point pour lui). Le joueur actif est prévenu 20 s avant.
- **Points ajustés à l'époque** : pour les événements anciens, la précision attendue est moins stricte (×1,5 avant 1500, ×2 avant l'an 1000, ×3 avant notre ère, ×4 avant -1000). La fenêtre de résultat le signale.
- **Records À la carte** : chaque combinaison jeu + filtre (« Marathon · Sport », « Sprint · XVIIIe siècle »…) a son propre record, visible dans un nouvel onglet des Classements.
- **Catégories plus justes** : la Politique a désormais ses propres mots-clés (élections, traités, constitutions…) au lieu d'être la catégorie par défaut, et le type d'événement donné par Wikidata (bataille, séisme, élection…) prime sur les mots du texte.
- **À la carte et Avec des amis** : les étapes se suivent dans la même fenêtre (plus d'écran d'accueil entraperçu entre les deux), avec une flèche pour revenir en arrière.
- **Plus fluide** : le téléchargement des événements laisse respirer l'interface (moins d'à-coups pendant la mise à jour).

## 1.11.0 (build 43)

- **Nouveau tutoriel guidé**, en 8 chapitres à faire dans l'ordre que l'on veut :
  - visites guidées sur les vrais écrans : l'élément concerné est entouré et expliqué, et pour certaines étapes on le touche soi-même (onglets, « À la carte », « Avec des amis »…) ;
  - entraînements courts pour chaque jeu (placer une carte, Avant ou après, Construis ta frise, Quelle époque ?), avec des conseils au moment utile ; ils ne comptent pas dans les records ;
  - progression « 3 / 8 » avec les chapitres restants, reprise à tout moment depuis la bannière de l'accueil, l'onglet Apprendre ou les Réglages.
- **À la carte : on choisit d'abord le jeu**, puis les événements :
  - jeux : Marathon, Sprint, Expert, Avant ou après, Construis ta frise, ou Entraînement libre (sans vies ni chrono, l'ancien mode filtré) ;
  - événements : tous, un thème, un siècle ou un pays ;
  - puis seul, à deux sur ce téléphone ou en ligne.
  - Une partie filtrée a ses propres records : elle ne fausse pas ceux du mode normal.
- **Multijoueur** :
  - tous les jeux acceptent un thème, un siècle ou un pays, en ligne comme sur un téléphone ;
  - en ligne, le duel classique se joue désormais sur la même carte pour les deux joueurs (5 manches), comme sur un téléphone : le coup de l'adversaire n'est montré qu'une fois la manche jouée par les deux ;
  - en ligne, on ajuste et on confirme l'année avant de l'envoyer (plus de coup parti par erreur en lâchant la carte) ;
  - Expert à deux (en ligne et sur un téléphone) : sans catégorie ni indice, sur toutes les époques, comme en solo.
- **Avant ou après ? : plus exigeant**. Une bonne réponse ne rend 30 s que si elle a pris 20 s ou moins (au lieu de 30 s) ; au-delà, elle en rend 15.

## 1.10.5 (build 42)

- **Plus de titres « Liste de… »** : quand l'événement renvoie d'abord à une page de liste (« Liste des évêques d'Uzès », « List of… », « Lista de… », « …listesi », « …列表 »), la carte prend la page suivante, sinon un titre tiré du texte.
- **Catégories plus justes** :
  - un mot-clé doit désormais être un vrai mot du texte : « mars » (le mois) ne range plus un événement en Exploration, « Edward » ne contient plus « war » ;
  - la phrase de l'événement compte trois fois plus que l'article Wikipédia ajouté : « siège du diocèse » ne fait plus une guerre ;
  - attentats, fusillades et bombes visant des civils vont en Catastrophes, plus en Guerres ; évêques, abbayes et chartreuses vont en Religion ;
  - en chinois, les caractères traditionnels sont reconnus en plus des simplifiés.
- **Plus de « Le, » orphelin** : une date complète est masquée d'un bloc pendant la partie (« Le 23 juin 1985, » → « Le ????, »), et les anciens textes amputés de leur date sont réparés (« Le, », « de a été », « en mai et, »).
- **Dates anciennes mieux cachées** : une année courte écrite après un mois n'apparaît plus pendant la partie (« mort le 27 janvier 98 », « 11 September 910 », « 28 de enero de 814 »).
- Les événements déjà téléchargés sont corrigés une fois au lancement suivant (titres, catégories, textes).

## 1.10.4 (build 41)

- **Quelle époque ? : « Lire la suite » sur la carte de l'événement**. Le texte complet (énoncé et article Wikipédia) s'ouvre dans la fenêtre de lecture, dates masquées pendant la partie.
- **« Lire la suite » fiable partout** : sur Android, un texte coupé n'était repéré que s'il était très long, si bien que le lien manquait parfois, par exemple sur l'écran de réponse de la Galerie. Le texte est désormais mesuré en entier.

## 1.10.3 (build 40)

- **Avant ou après ? : chaque bonne réponse rend du temps**.
  - Une bonne réponse donnée en 30 secondes ou moins rend 30 secondes ; au-delà, elle en rend 15.
  - Le chrono ne dépasse jamais une minute. Aux niveaux serrés, on réfléchit plus longtemps, donc le temps baisse peu à peu, tout en laissant le temps de lire les cartes.
  - Une erreur coûte toujours 5 secondes.
  - Le temps rendu ou perdu s'affiche avec la réponse.
- **Quelle époque ? : plus de frise, un sélecteur d'année en trois touchers** : la centaine (rangée colorée selon l'époque), puis la dizaine, puis l'année. On peut valider dès la centaine ou la dizaine (le milieu est retenu), et toucher l'année pour la saisir au clavier.
- **Quelle époque ? : l'événement est affiché** sous l'image, dates masquées. Un portrait seul ne disait pas s'il s'agissait d'une naissance, d'une mort ou d'une invention. L'indice (−30 %) donne désormais l'époque.

## 1.10.2 (build 39)

- **En ligne, les parties puisent dans tout Wikipédia** : ce qui est téléchargé sur le téléphone ne sert plus qu'à jouer hors connexion.
  - Galerie : à chaque partie, l'app explore de nouveaux jours de l'année sur Wikipédia et affiche les images directement depuis Wikimedia Commons. Elle choisit d'abord des images jamais jouées et non téléchargées, pour garder intacte la réserve hors connexion.
  - Jeux de frise : à chaque partie en ligne, de nouveaux événements arrivent de Wikipédia en arrière-plan. Les événements **jamais joués passent en premier** dans tous les modes, donc les cartes ne reviennent plus en boucle. La Révision continue de faire revenir les événements déjà vus.
  - Hors connexion, l'app garde une réserve d'événements et d'images jamais joués.
- **Onglet Galerie allégé** :
  - le nombre d'images disponibles n'apparaît plus, comme pour les jeux de frise ; il reste visible dans les Réglages ;
  - le raccourci vers les statistiques est retiré, puisqu'elles sont déjà dans l'onglet Progrès ;
  - le réglage des images sensibles est seulement dans les Réglages.
- **Que montre l'image ? : l'intrus ne se repère plus à sa forme** :
  - en ligne, les fausses réponses viennent de tout Wikipédia, parmi les articles proches du sujet : pour un western, d'autres westerns ; pour un roi, d'autres souverains. Wikidata vérifie qu'elles sont de même nature, ce qui écarte aussi les propositions ambiguës, comme l'acteur d'un film quand l'image montre l'affiche ;
  - aucune proposition impossible à départager : rien du même auteur que la bonne réponse (deux œuvres de Mozart face à un portrait de Mozart), aucune copie ni variante portant le même nom (une autre « Joconde »), aucun intitulé identique à l'année près, et aucun proche portant le même nom (Pierre Curie pour Marie Curie) ;
  - la question devient « Quel sujet cette image illustre-t-elle ? » : Wikipédia illustre parfois un sujet avec une image liée (le portrait du compositeur pour une symphonie) ;
  - les précisions de Wikipédia entre parenthèses, par exemple « (roi de France) », sont retirées des propositions ;
  - les fausses réponses ressemblent à la bonne par la longueur et par la présence d'un nombre ;
  - les dates restent masquées.
- Les images en ligne s'affichent correctement : Wikimedia exige l'identifiant de l'application. Cela concerne aussi les parties d'images à deux en ligne.

## 1.10.1 (build 38)

- **Quelle époque ?** : il suffit de **toucher la frise** pour placer le repère, sans le faire glisser depuis l'autre bout.
  - Des boutons d'époque cadrent la frise en un toucher.
  - On affine avec −10, −1, +1 et +10, et on peut toujours taper la date.
  - Aucun repère n'est posé au départ, donc aucune réponse n'est suggérée.
  - Le toucher pour placer fonctionne aussi à l'étape « Confirmer » des modes classiques.
- **« Lire la suite » partout** : réponses de la Galerie, cartes d'Avant ou après et de Construis ta frise, cartes déjà posées. Le texte complet s'ouvre dans une fenêtre, avec les dates masquées tant qu'on joue.
- **Avant ou après ?** : après une réponse, le chrono s'arrête et rien ne passe tout seul. On lit les deux cartes, puis on touche « Suivant ». C'est pareil en ligne, avec « Continuer ».
- **Que montre l'image ? plus difficile** : les fausses réponses sont de même nature que la bonne (une personne contre des personnes, de même métier si possible ; un monument contre des monuments), de même époque et de description proche. L'app garde une réserve de 300 fiches légères pour les choisir.
- **Plus d'images hors connexion** : 60 prêtes (environ 5 Mo) et 160 au plus par langue.
- **Fin de partie cohérente** : le « rang » calculé sur une seule partie reprenait les noms des titres de niveau, si bien qu'on pouvait être « Oracle Temporel » au niveau 2. Désormais :
  - la partie reçoit une appréciation en étoiles (0 à 3, comme la campagne) ;
  - l'écran affiche ton **rang de chroniqueur**, c'est-à-dire ton niveau gagné partie après partie, avec ce qu'il manque pour le rang suivant.
- « Gardien des Ages » devient « Gardien des Âges ».

## 1.10.0 (build 37) — la Galerie

- **Nouvel onglet « Galerie »** consacré aux jeux d'images, à part des jeux de frise :
  - **Quelle époque ?** : une image d'archive (photo, tableau, gravure, monument), sans titre ; on la place sur la frise. Indice facultatif : la légende masquée (−30 %).
  - **Que montre l'image ?** : quatre propositions, une seule est la bonne (+100), puis un bonus si l'on trouve l'époque (+50).
  - Seul (10 images), à deux sur le même téléphone (12 images, chacun la sienne) ou en ligne (5 chacun).
- **Crédits** : bouton « i » sur chaque image (auteur, licence, source Wikimedia Commons). Le lien vers la source n'apparaît qu'après la réponse, car il contient souvent la date. Seules des images libres de Commons sont utilisées.
- **Filtrage** :
  - les images « trop parlantes » sont écartées : cartes, drapeaux, blasons, affiches, documents, timbres, pièces, et les formats non photographiques ;
  - les images sensibles (guerres, catastrophes, violences) sont masquées par défaut, avec un réglage pour les afficher.
- **Hors connexion, sans alourdir l'app** : environ 40 images prêtes (≈ 3 Mo) et 120 au plus par langue (≈ 8 Mo). Les plus jouées sont supprimées en premier, et un bouton dans les Réglages libère l'espace.
- **Statistiques séparées** : sélecteur « Jeux de frise / Galerie » dans les statistiques, avec un calendrier d'activité, des records et des badges propres à la Galerie (Œil de lynx, Conservateur).

## 1.9.1 (build 36)

- **Avant ou après ? et Construis ta frise à deux**, sur le même téléphone et en ligne :
  - Avant ou après : 8 manches ; chaque joueur reçoit sa propre paire, de même difficulté que celle de l'adversaire (on ne peut pas copier), et les dates se rapprochent de manche en manche.
  - Construis ta frise : une frise commune, 12 cartes posées à tour de rôle ; chaque carte garde la couleur de son joueur et rapporte plus quand la frise s'allonge.
- **Duel sur ce téléphone** : choix entre Classique, Avant ou après et Construis ta frise.
- **Salon en ligne** : choix du mode à la création (Classique, Avant ou après, Construis ta frise, Expert), affiché dans la salle d'attente. Les anciens salons restent compatibles.

## 1.9.0 (build 35) — nouvelle organisation et nouveaux modes

### Accueil réorganisé en quatre onglets
- **Jouer** : défi du jour en tête, campagne, parties rapides (Marathon, Sprint, Construis ta frise, Avant ou après), « À la carte » (thème, siècle, pays, Expert) et « Avec des amis » (même téléphone ou en ligne).
- **Apprendre** : révision (avec le nombre de cartes à revoir), encyclopédie, tutoriel.
- **Progrès** : niveau, statistiques, records, badges, campagne.
- **Profil** : compte, réglages, thème.
- Le choix « Solo / En ligne » disparaît des modes solo ; le jeu à plusieurs a sa propre entrée.

### Nouveaux modes
- **Avant ou après ?** : deux événements, lequel est le plus ancien ? 60 secondes, cinq niveaux de plus en plus serrés (de plus de 300 ans d'écart à moins de 10). Une erreur coûte 5 secondes et fait redescendre d'un niveau. Les années s'affichent après chaque réponse.
- **Construis ta frise** : place chaque événement avant, après ou entre les cartes déjà posées, sans deviner l'année. Plus la frise s'allonge, plus chaque carte rapporte. Trois vies, et la carte rejoint toujours sa vraie place pour qu'on apprenne en jouant.
- **Campagne « La Grande Frise »** :
  - une histoire en sept chapitres, un par époque, avec un sceau à récupérer face à un Gardien ;
  - chaque chapitre compte quatre étapes qui mêlent les mécaniques du jeu ;
  - de 0 à 3 étoiles par étape, avec des objectifs adaptés à la durée de l'époque ;
  - les cartes sont tirées au hasard à chaque essai, donc on peut rejouer.
- **Expédition de la semaine** : dès le premier sceau, une nouvelle période à explorer chaque semaine, générée automatiquement, sans fin.
- **Durable** : le dernier chapitre et les expéditions suivent l'année en cours.
- 5 nouveaux badges : Bâtisseur, Éclair, Premier sceau, Gardien de la Frise, Explorateur.
- La progression de campagne est sauvegardée avec le compte (règles Firestore à republier).

### Cohérence
- **Référentiel unique des modes** : mêmes couleurs, icônes et noms partout (accueil, fin de partie, records, statistiques).
- **Statistiques** : les modes relatifs affichent un taux de réussite au lieu d'un écart en années, et ils ne faussent plus la précision, les badges d'époque ni la révision.
- **Frise** : les années sont plus nombreuses à tous les niveaux de zoom.

## 1.8.6 (build 34) — audit sécurité et données personnelles

- **Sauvegarde Android automatique désactivée** : les fichiers de l'app, dont le jeton de connexion, ne sont plus copiés sur Google Drive. Seule la sauvegarde du compte existe.
- **Permissions** : 23 permissions inutiles ajoutées par des bibliothèques sont bloquées (pastilles d'icônes des lanceurs, service audio en arrière-plan, origine d'installation).
- **Déconnexion** : choix entre « Garder ma progression ici » et « Effacer ce téléphone », pour un appareil prêté ou partagé.
- **Comptes e-mail** :
  - un e-mail de vérification est envoyé à la création, avec un rappel et un bouton de renvoi tant que l'adresse n'est pas confirmée ;
  - les nouveaux mots de passe font 8 caractères minimum.
- **Salons multijoueur** : la date d'expiration est obligatoire (2 jours maximum) et non modifiable, donc aucun salon ne reste indéfiniment.
- **Liens** : seules les pages web (http/https) s'ouvrent depuis une fiche d'événement.
- **Journaux** : seuls les codes d'erreur sont écrits, jamais d'adresse e-mail ni d'identifiant.
- **Statistiques** : la dernière requête construite par concaténation passe en paramètre.
- **Choix Solo / À plusieurs** : les deux options ont le même style ; « À plusieurs » ne semble plus présélectionné.

## 1.8.5 (build 33)

- **Accueil** : la carte « Sauvegarde ta progression » disparaît dès qu'un compte est relié, sans redémarrer l'app. Avant, une liaison ne changeait pas l'identifiant, donc Firebase ne prévenait pas l'accueil.
- **Compte Google** :
  - « Ajouter un mot de passe » permet aussi de se connecter avec la même adresse et un mot de passe. Si Firebase refuse, un e-mail est envoyé pour créer le mot de passe.
  - Une session Google trop ancienne est renouvelée automatiquement, y compris pour supprimer le compte.
  - Relier un compte Google déjà utilisé par un autre compte Chrono-Chasseur est refusé avec une explication, au lieu de changer de compte sans prévenir.
- **Connexion par e-mail** : en cas d'échec, le message rappelle d'utiliser « Continuer avec Google » si le compte a été créé avec Google.

## 1.8.4 (build 32)

- **Connexion Google activée** : le bouton « Continuer avec Google » apparaît dans Compte & sauvegarde (ID client Web du projet Firebase intégré).
- **Réglages sauvegardés avec le compte** : thème, langue, sons, vibrations, animations, décor, pseudo multijoueur, répartition des ères, heure du rappel. Le changement le plus récent l'emporte, et ils s'appliquent tout de suite après la connexion. Nouvelles règles Firestore à publier.
- **Préparation à la publication** :
  - attribution Wikipédia (CC BY-SA 4.0) dans la fiche détaillée et dans Réglages → À propos ;
  - politique de confidentialité prête à publier (`docs/POLITIQUE-DE-CONFIDENTIALITE.md`) ;
  - règles Firestore renforcées (taille des sauvegardes limitée).

## 1.8.3 (build 31)

- **Identité visuelle** : les émojis sont remplacés partout par des icônes dessinées (vies, série, badges, modes, fenêtres, statistiques…).
- **Carte d'événement** : toute la carte se glisse sur la frise (fini le conflit entre lire et déplacer). Le texte est résumé, « Lire la suite » ouvre le texte complet. Les indices de date restent masqués.
- **Frise** : les années restent affichées à tous les niveaux de zoom ; les noms d'ères sont centrés sur leur partie visible au lieu d'être coupés au bord.
- **Statistiques** :
  - le calendrier d'activité tient dans l'écran et montre bien le jour joué ;
  - toutes les données suivent le mode choisi : chiffres, activité, écarts et catégories ;
  - les écarts sont colorés du vert au rouge, et les catégories sont classées en barres ;
  - la précision est expliquée (écart de 20 ans au plus) et la courbe de score indique quand elle apparaît.
- **Vies** : « vies restantes : 2 », puis « plus aucune vie » au lieu de « 0 vie(s) ».
- Textes en français au tutoiement, partout.

## 1.8.2 (build 30)

- **Zoom au pincement** : le point sous les doigts reste sous les doigts, et la frise ne saute plus quand on relâche un doigt.
- **Résultat** : la fiche s'affiche sous la frise au lieu de la recouvrir. « Ta réponse » et « Bonne réponse » sont côte à côte, et la frise reste zoomable pour comparer avant de passer à la carte suivante.

## 1.8.1 (build 29) — testée sur émulateur avant livraison

- **Plantage au lancement de la 1.8.0 corrigé** : une mauvaise version d'`expo-asset` (57 au lieu de 12) était installée automatiquement.
- **Comptes en ligne** (Google + e-mail) : un invité peut relier sa progression à un compte sans rien perdre, se connecter sur un autre téléphone (fusion des progressions), se déconnecter ou supprimer son compte. Sauvegarde automatique après chaque partie. Voir `docs/COMPTES-EN-LIGNE.md`.
- **Frise réécrite** : zoom et défilement fluides (fil d'affichage), plus de chiffres superposés ni de titres qui sautent, dézoom jusqu'à la vue d'ensemble, cadrage automatique sur la bonne réponse.
- **Sons** : passage d'`expo-av` (obsolète) à `expo-audio`, sans permission micro.
- **Tutoriel** : l'indice ne donne plus la réponse, tranches de siècles cohérentes, textes corrigés.
- **Masquage des dates** : gère « AD 9 », les décennies « 1780s / 0s », et ignore les pages Wikipédia « année / décennie ».
- **Accueil** : nombre d'événements jouables exact ; « Classement » renommé « Mes records ».
- Identifiant Android : `com.philippetankoy.chronochasseur`.

## 1.7.0 (build 27)

### Jeu
- **Marathon** : la partie s'arrête après 3 erreurs (plus de 100 ans d'écart), comme annoncé. Les vies sont affichées.
- **Expert** : sans indice ni catégorie, 3 vies, points ×2 (la description promettait « scores doublés » sans le faire).
- **Série** : le badge ×1.5 n'apparaît qu'à partir de 5 bonnes réponses (seuil réel du bonus).
- **Pause** : nouveau bouton « Terminer et voir le score ». Les modes sans fin ont enfin un écran de résultats et débloquent les badges.
- **Rejouer** relance exactement le même mode (catégorie, siècle ou pays conservé).
- **Défi du jour** : basé sur la date locale (plus de décalage entre minuit et 2 h), n'est plus marqué « terminé » quand il n'a pas pu se charger, et compte dans les révisions et l'encyclopédie.
- **Mode filtré sans événement** : écran explicite au lieu de servir des événements hors filtre.
- **Badges** : « Perfectionniste » se base sur la meilleure série de la partie, et non plus sur la dernière.
- **Duel local** : l'année visée était mal calculée (la frise n'est pas linéaire), et le joueur 2 voyait le choix du joueur 1. Les deux problèmes sont corrigés.

### Masquage des dates
- Le texte Wikipédia n'est plus amputé au téléchargement (les phrases devenaient incompréhensibles).
- Pendant la partie, la carte remplace les indices par `????` : année exacte et années proches, plages, siècles, décennies et millénaires, dans les 5 langues. Le texte complet reste visible dans « Voir le détail » après la réponse.

### Gestes et interface
- **Carte** : le glisser ne peut plus être interrompu ; la description défile dans une zone plus grande ; la taille s'adapte à l'écran.
- **Frise** : le zoom reste ancré sous les doigts, boutons − / + ajoutés, graduations lisibles (y compris av. J.-C.), affichage fluide même très zoomé.
- **Fenêtres et messages** aux couleurs de l'app partout (plus de boîtes grises du système).
- **Notifications** : aucune demande d'autorisation au démarrage. L'app l'explique d'abord dans son propre style, depuis les Réglages ou après le premier défi du jour. Le rappel quotidien fonctionne de nouveau sur Android.
- **Langue** : celle du téléphone est détectée au premier lancement ; toutes les chaînes sont traduites (fr, en, es, zh, tr).
- **Accueil** : barre de progression du niveau, chargement plus rapide.

### Multijoueur
- Un coup n'est joué que si la carte est lâchée sur la frise.
- Même barème de points que le solo.
- Le dernier coup de l'adversaire est affiché.
- L'écran de résultats ne disparaît plus quand l'adversaire ferme le salon.
- Le mode et le filtre choisis sont visibles dans la salle d'attente.
- Règles de sécurité Firestore ajoutées au projet (`firestore.rules`), et date d'expiration des salons (`expiresAt`) pour une politique TTL.

### Technique
- Dépendances alignées sur Expo SDK 54.
- Nettoyage de la base Wikipédia exécuté une seule fois par version.
- Écritures SQLite groupées en transactions.
- Téléchargements dédoublonnés.
- Signature release locale via `plugins/withReleaseSigning.js`.
- `credentials.json` exclu de Git.
