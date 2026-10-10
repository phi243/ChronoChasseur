/**
 * Date du jour au format `YYYY-MM-DD`, dans le fuseau horaire du téléphone.
 *
 * À utiliser partout où l'on raisonne en « jour » (défi quotidien, sessions,
 * heatmap) : `toISOString()` renvoie la date UTC, ce qui décale d'un jour
 * entre minuit et 2 h du matin en France.
 */
export function localDateString(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
