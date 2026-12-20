import { requireOptionalNativeModule } from 'expo';

/**
 * Icône de l'app sur l'écran d'accueil du téléphone (Android). Le changement
 * est appliqué quand on quitte l'app : le faire pendant qu'elle est affichée la
 * fermerait (cf. modules/app-icon).
 */
export type AppIconName = 'montgolfiere' | 'fiche' | 'sceau' | 'sablier';

const native = requireOptionalNativeModule<{ current: () => string; choose: (name: string) => void }>('AppIcon');

export const APP_ICONS: { name: AppIconName; image: number }[] = [
  { name: 'montgolfiere', image: require('../../assets/art/icone-montgolfiere.webp') },
  { name: 'fiche', image: require('../../assets/art/icone-fiche.webp') },
  { name: 'sceau', image: require('../../assets/art/icone-sceau.webp') },
  { name: 'sablier', image: require('../../assets/art/icone-sablier.webp') },
];

/** Faux là où le système ne le permet pas (iPhone) : le choix n'est pas proposé. */
export const canChooseAppIcon = native !== null;

export function currentAppIcon(): AppIconName {
  const name = native?.current();
  return APP_ICONS.find((i) => i.name === name)?.name ?? 'montgolfiere';
}

export function chooseAppIcon(name: AppIconName): void {
  native?.choose(name);
}
