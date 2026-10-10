/**
 * Plugin de configuration Expo : signature des APK « release » compilés en local.
 *
 * Le dossier `android/` est régénéré par `npx expo prebuild --clean` (il n'est
 * pas suivi par Git). Ce plugin y réinjecte à chaque fois :
 *   - la configuration de signature `release`, lue depuis `credentials.json`
 *     (fichier local, exclu de Git, au format d'EAS « credentialsSource: local ») ;
 *   - quelques réglages Gradle pour compiler sur une machine avec peu de RAM
 *     et uniquement pour les téléphones récents (arm64-v8a).
 *
 * Les mots de passe ne sont écrits que dans `android/gradle.properties`
 * (généré, ignoré par Git), jamais dans les fichiers suivis.
 * Sans `credentials.json`, le plugin ne fait rien (signature debug par défaut).
 */
const fs = require('fs');
const path = require('path');
const { withAppBuildGradle, withGradleProperties } = require('expo/config-plugins');

function readCredentials(projectRoot) {
  const file = path.join(projectRoot, 'credentials.json');
  if (!fs.existsSync(file)) return null;
  try {
    const ks = JSON.parse(fs.readFileSync(file, 'utf8'))?.android?.keystore;
    if (!ks?.keystorePath) return null;
    return { ...ks, keystorePath: path.resolve(projectRoot, ks.keystorePath).replace(/\\/g, '/') };
  } catch {
    return null;
  }
}

function setProp(props, key, value) {
  const existing = props.find((p) => p.type === 'property' && p.key === key);
  if (existing) existing.value = value;
  else props.push({ type: 'property', key, value });
}

const RELEASE_BLOCK = `
        release {
            storeFile file(CHRONO_RELEASE_STORE_FILE)
            storePassword CHRONO_RELEASE_STORE_PASSWORD
            keyAlias CHRONO_RELEASE_KEY_ALIAS
            keyPassword CHRONO_RELEASE_KEY_PASSWORD
        }`;

module.exports = function withReleaseSigning(config) {
  config = withGradleProperties(config, (cfg) => {
    const props = cfg.modResults;
    setProp(props, 'org.gradle.jvmargs', '-Xmx2048m -XX:MaxMetaspaceSize=512m -Dfile.encoding=UTF-8');
    setProp(props, 'org.gradle.parallel', 'false');
    setProp(props, 'org.gradle.workers.max', '2');
    setProp(props, 'reactNativeArchitectures', 'arm64-v8a');

    const creds = readCredentials(cfg.modRequest.projectRoot);
    if (creds) {
      setProp(props, 'CHRONO_RELEASE_STORE_FILE', creds.keystorePath);
      setProp(props, 'CHRONO_RELEASE_STORE_PASSWORD', creds.keystorePassword);
      setProp(props, 'CHRONO_RELEASE_KEY_ALIAS', creds.keyAlias);
      setProp(props, 'CHRONO_RELEASE_KEY_PASSWORD', creds.keyPassword);
    }
    return cfg;
  });

  config = withAppBuildGradle(config, (cfg) => {
    if (!readCredentials(cfg.modRequest.projectRoot)) return cfg;
    let gradle = cfg.modResults.contents;
    if (!gradle.includes('CHRONO_RELEASE_STORE_FILE')) {
      gradle = gradle.replace(/signingConfigs\s*\{/, (m) => `${m}${RELEASE_BLOCK}`);
      gradle = gradle.replace(
        /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
        '$1signingConfig signingConfigs.release',
      );
    }
    cfg.modResults.contents = gradle;
    return cfg;
  });

  return config;
};
