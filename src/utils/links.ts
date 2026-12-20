/**
 * Adresses que l'app accepte d'ouvrir ou d'afficher : uniquement les sites de
 * Wikimedia (Wikipédia, Commons, Wikidata), en HTTPS. Une fiche reçue d'un
 * autre joueur (salon en ligne) ne peut donc mener nulle part ailleurs.
 */
const TRUSTED_RE = /^https:\/\/(?:[a-z0-9-]+\.)*(?:wikipedia|wikimedia|wikidata|wikisource)\.org\//i;

export function isTrustedUrl(url: string | null | undefined): boolean {
  return TRUSTED_RE.test(String(url ?? ''));
}
