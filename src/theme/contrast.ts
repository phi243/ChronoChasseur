/**
 * Lisibilité des couleurs (WCAG) : une même couleur d'identité (mode de jeu,
 * catégorie, thème) est éclaircie ou foncée juste ce qu'il faut pour rester
 * lisible sur le fond où elle s'affiche, en clair comme en sombre.
 */

type Rgb = [number, number, number];

function parse(hex: string): Rgb {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb;
}

const toHex = (c: Rgb) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Rapport de contraste entre deux couleurs (1 à 21). */
export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const DARK_INK = '#14110D';
const cache = new Map<string, string>();

/** Couleur la plus proche de `color` dont le contraste avec `background` atteint `min`. */
export function readable(color: string, background: string, min = 4.5): string {
  const key = `${color}|${background}|${min}`;
  const known = cache.get(key);
  if (known) return known;
  const target: Rgb = luminance(background) < 0.2 ? [255, 255, 255] : [0, 0, 0];
  const from = parse(color);
  let out = toHex(from);
  for (let step = 1; step <= 25 && contrastRatio(out, background) < min; step++) {
    const k = step / 25;
    out = toHex(from.map((v, i) => v + (target[i] - v) * k) as Rgb);
  }
  cache.set(key, out);
  return out;
}

/** Texte à poser sur un fond de couleur : blanc ou encre, selon ce qui se lit le mieux. */
export function inkOn(background: string): string {
  return contrastRatio('#ffffff', background) >= Math.min(4.5, contrastRatio(DARK_INK, background)) ? '#ffffff' : DARK_INK;
}
