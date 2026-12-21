# Chrono-Chasseur

## Publication dans Agora

Agora est le magasin d'applis personnel du propriétaire (dépôt public `phi243/agora`, page https://phi243.github.io/agora/).
C'est le seul endroit où l'appli est distribuée : jamais d'APK sur Google Drive, dans la conversation ni dans git.

- Chaque nouvelle version est publiée dans Agora dès qu'elle est terminée et vérifiée, **sans attendre qu'on le demande**,
  d'abord en test (`--prerelease`). Dire ensuite : « La version X est en test dans Agora ».
- Quand le propriétaire dit qu'elle est bonne, ou demande une publication directe, la rendre publique :
  `gh release edit chronochasseur-v<version> --repo phi243/agora --prerelease=false`
- Utiliser `gh` uniquement, sans ouvrir ni modifier le code d'Agora. Le guide fait foi :
  `gh api repos/phi243/agora/contents/PUBLIER.md -H "Accept: application/vnd.github.raw"`
- Id de l'appli : `chronochasseur` (ne change jamais). Étiquette : `chronochasseur-v<version>`.
- Dossier `agora/` : mettre à jour `fiche.json` (version, `versionCode`, notes techniques, lien du commit) et
  `nouveautes.md` (une ligne `- ` par changement, en phrases simples, sans jargon). Refaire les captures
  (`capture-1.png`…, en français, téléphone en portrait) seulement quand l'apparence change, l'icône aussi.
- Commande, tous les fichiers en une fois (icône et captures seulement si elles ont changé) :
  `gh release create chronochasseur-v<version> releases/ChronoChasseur-<version>-build<code>.apk agora/fiche.json --repo phi243/agora --title "Chrono-Chasseur <version>" --notes-file agora/nouveautes.md --prerelease`
- Vérifier : `gh run list --repo phi243/agora --limit 3`, puis `curl -s "https://phi243.github.io/agora/catalog.json?t=1"`
  (la version apparaît, et son étiquette n'est pas dans `problemes`).
- Le `versionCode` augmente à chaque version. Toujours la même clé de signature (certificat SHA-256 `2bd42f71…`).
- Tout ce qui est publié est public : ni secret, ni donnée personnelle dans l'APK, la fiche ou les notes.
