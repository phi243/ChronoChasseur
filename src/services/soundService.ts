import { Audio, AVPlaybackSource } from 'expo-av';
import { isSoundEnabled } from './settingsService';

/**
 * Lecteur léger de petits effets sonores via expo-av.
 * Charge UNE FOIS chaque fichier au démarrage (`initSounds()`),
 * puis `play('click')` n'a aucune latence.
 *
 * Toujours respecte le toggle `isSoundEnabled()` (préf utilisateur).
 */

type SoundKey = 'click' | 'success' | 'error';

const SOURCES: Record<SoundKey, AVPlaybackSource> = {
  click:   require('../../assets/sounds/click.wav'),
  success: require('../../assets/sounds/success.wav'),
  error:   require('../../assets/sounds/error.wav'),
};

const sounds: Partial<Record<SoundKey, Audio.Sound>> = {};
let initialized = false;

export async function initSounds(): Promise<void> {
  if (initialized) return;
  try {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: false,
      staysActiveInBackground: false,
      shouldDuckAndroid: true,
    });
    for (const key of Object.keys(SOURCES) as SoundKey[]) {
      const { sound } = await Audio.Sound.createAsync(SOURCES[key], {
        volume: 0.7,
        shouldPlay: false,
      });
      sounds[key] = sound;
    }
    initialized = true;
  } catch (e) {
    console.warn('[soundService] initSounds failed', e);
  }
}

export async function play(key: SoundKey): Promise<void> {
  if (!isSoundEnabled()) return;
  if (!initialized) {
    // init paresseuse au cas où l'app n'aurait pas pu init au démarrage
    await initSounds();
  }
  const s = sounds[key];
  if (!s) return;
  try {
    await s.setPositionAsync(0);
    await s.playAsync();
  } catch {
    // ignore — son non chargé / lecture en cours
  }
}

export async function unloadSounds(): Promise<void> {
  for (const key of Object.keys(sounds) as SoundKey[]) {
    try { await sounds[key]?.unloadAsync(); } catch {}
    delete sounds[key];
  }
  initialized = false;
}
