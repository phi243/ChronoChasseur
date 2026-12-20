import React from 'react';
import { Text as RNText, StyleSheet, type TextProps, type TextStyle } from 'react-native';
import { i18n } from '../i18n';

/**
 * Texte de l'app : choisit le bon fichier de police Archivo d'après la graisse.
 *
 *   - corps de texte : Archivo, du Medium au ExtraBold ;
 *   - grands titres (graisse 800 ou plus, à partir de 18 points) : Archivo
 *     large, la voix des affiches ;
 *   - `fontFamily: 'cote'` : Courier Prime, pour le tampon et les cotes.
 *
 * Archivo n'a pas de caractères chinois : en chinois, on garde la police du
 * téléphone avec la graisse demandée.
 */
export const FONT = {
  medium: 'Archivo-Medium',
  semibold: 'Archivo-SemiBold',
  bold: 'Archivo-Bold',
  extrabold: 'Archivo-ExtraBold',
  wide: 'ArchivoWide-ExtraBold',
  black: 'ArchivoWide-Black',
  stamp: 'CourierPrime-Bold',
} as const;

const WIDE_FROM = 18;

function weightOf(w: TextStyle['fontWeight']): number {
  if (w === undefined || w === null || w === 'normal') return 500;
  if (w === 'bold') return 700;
  const n = Number(w);
  return Number.isFinite(n) ? n : 500;
}

/** Police et graisse à appliquer pour un style donné (utile hors de ce composant). */
export function fontFor(style: TextStyle | undefined): TextStyle {
  const s = style ?? {};
  if (s.fontFamily === 'cote') return { fontFamily: FONT.stamp, fontWeight: 'normal' };
  if (s.fontFamily) return {};
  const w = weightOf(s.fontWeight);
  if (i18n.locale === 'zh') return { fontWeight: w >= 800 ? '800' : w >= 600 ? '700' : 'normal' };
  const size = s.fontSize ?? 14;
  const family = w >= 900 ? FONT.black
    : w >= 800 ? (size >= WIDE_FROM ? FONT.wide : FONT.extrabold)
      : w >= 700 ? FONT.bold
        : w >= 600 ? FONT.semibold : FONT.medium;
  // Android superposerait un faux gras à une police déjà grasse.
  return { fontFamily: family, fontWeight: 'normal' };
}

/** Un texte dans un texte garde la police de son parent, sauf graisse demandée. */
const Nested = React.createContext(false);

export const Text = React.forwardRef<RNText, TextProps>(function Text({ style, children, ...rest }, ref) {
  const nested = React.useContext(Nested);
  const flat = StyleSheet.flatten(style) as TextStyle | undefined;
  // Un grand titre grossit moins que le reste : sinon, un long mot se couperait au milieu.
  const cap = (flat?.fontSize ?? 0) >= 28 && rest.maxFontSizeMultiplier === undefined ? { maxFontSizeMultiplier: 1.1 } : null;
  const font = nested && !flat?.fontWeight && !flat?.fontFamily ? undefined : fontFor(flat);
  return (
    <RNText ref={ref} {...rest} {...cap} style={[flat, font]}>
      {typeof children === 'string' ? children : <Nested.Provider value>{children}</Nested.Provider>}
    </RNText>
  );
});

export default Text;
