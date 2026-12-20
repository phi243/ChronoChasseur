/**
 * Icônes au choix (Android) : ajoute au projet natif les images de
 * assets/icons et une entrée de lancement (« activity-alias ») par icône,
 * désactivée par défaut. Le module modules/app-icon active celle que le joueur
 * choisit dans les Réglages.
 */
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const ICONS = { fiche: '#EE7A57', sceau: '#16130F', sablier: '#FAF5EB' };

const withIconFiles = (config) => withDangerousMod(config, ['android', async (cfg) => {
  const src = path.join(cfg.modRequest.projectRoot, 'assets/icons');
  const res = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res');
  const write = (dir, file, data) => {
    fs.mkdirSync(path.join(res, dir), { recursive: true });
    fs.writeFileSync(path.join(res, dir, file), data);
  };
  for (const [name, color] of Object.entries(ICONS)) {
    const front = fs.readFileSync(path.join(src, `${name}-avant.png`));
    write('drawable-xxxhdpi', `icone_${name}_avant.png`, front);
    write('mipmap-xxxhdpi', `icone_${name}.png`, fs.readFileSync(path.join(src, `${name}.png`)));
    write('mipmap-anydpi-v26', `icone_${name}.xml`, `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@color/icone_${name}_fond"/>
  <foreground android:drawable="@drawable/icone_${name}_avant"/>
</adaptive-icon>
`);
    write('values', `icone_${name}.xml`, `<resources><color name="icone_${name}_fond">${color}</color></resources>\n`);
  }
  return cfg;
}]);

const withAliases = (config) => withAndroidManifest(config, (cfg) => {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
  const others = (app['activity-alias'] ?? []).filter((a) => !a.$['android:name'].startsWith('.Icone_'));
  app['activity-alias'] = [...others, ...Object.keys(ICONS).map((name) => ({
    $: {
      'android:name': `.Icone_${name}`,
      'android:targetActivity': '.MainActivity',
      'android:enabled': 'false',
      'android:exported': 'true',
      'android:icon': `@mipmap/icone_${name}`,
      'android:roundIcon': `@mipmap/icone_${name}`,
    },
    'intent-filter': [{
      action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
      category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
    }],
  }))];
  return cfg;
});

module.exports = (config) => withAliases(withIconFiles(config));
