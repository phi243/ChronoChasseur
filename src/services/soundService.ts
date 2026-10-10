import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { isSoundEnabled } from './settingsService';

/**
 * Petits effets sonores (expo-audio, remplaçant d'expo-av).
 * Chaque son est chargé UNE fois (`initSounds()` au démarrage), puis
 * `play('click')` le rejoue depuis le début sans latence.
 *
 * Respecte toujours le réglage « Sons d'interface » et le mode silencieux.
 */

type SoundKey = 'click' | 'success' | 'error';

const SOURCES: Record<SoundKey, number> = {
  click:   require('../../assets/sounds/click.wav'),
  success: require('../../assets/sounds/success.wav'),
  error:   require('../../assets/sounds/error.wav'),
};

const players: Partial<Record<SoundKey, AudioPlayer>> = {};
let initialized = false;

export async function initSounds(): Promise<void> {
  if (initialized) return;
  try {
    await setAudioModeAsync({
      playsInSilentMode: false,
      shouldPlayInBackground: false,
      interruptionMode: 'mixWithOthers',
    });
    for (const key of Object.keys(SOURCES) as SoundKey[]) {
      const player = createAudioPlayer(SOURCES[key]);
      player.volume = 0.7;
      players[key] = player;
    }
    initialized = true;
  } catch (e) {
    console.warn('[soundService] initSounds failed', e);
  }
}

export async function play(key: SoundKey): Promise<void> {
  if (!isSoundEnabled()) return;
  if (!initialized) await initSounds();
  const p = players[key];
  if (!p) return;
  try {
    await p.seekTo(0);
    p.play();
  } catch {
    // son non chargé : on ignore
  }
}

export function unloadSounds(): void {
  for (const key of Object.keys(players) as SoundKey[]) {
    try { players[key]?.remove(); } catch {}
    delete players[key];
  }
  initialized = false;
}
