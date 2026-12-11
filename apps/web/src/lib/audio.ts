'use client';

import { Howl } from 'howler';

export type SoundEffectId =
  | 'deal'
  | 'draw'
  | 'swap'
  | 'coupe-ok'
  | 'coupe-fail'
  | 'stop'
  | 'power'
  | 'win';

const SOUND_FILES: Record<SoundEffectId, string> = {
  deal: '/sounds/deal.mp3',
  draw: '/sounds/draw.mp3',
  swap: '/sounds/swap.mp3',
  'coupe-ok': '/sounds/coupe-ok.mp3',
  'coupe-fail': '/sounds/coupe-fail.mp3',
  stop: '/sounds/stop.mp3',
  power: '/sounds/power.mp3',
  win: '/sounds/win.mp3',
};

const HAPTIC_PATTERNS: Record<SoundEffectId, number | number[]> = {
  deal: 12,
  draw: 15,
  swap: 22,
  'coupe-ok': [20, 25, 30],
  'coupe-fail': [60, 40, 60],
  stop: [40, 30, 80],
  power: [25, 20, 25],
  win: [30, 30, 50, 30, 80],
};

class GameAudioManager {
  private readonly cache = new Map<SoundEffectId, Howl>();
  private soundEnabled = true;
  private hapticsEnabled = true;

  setPreferences(prefs: { soundEnabled?: boolean; hapticsEnabled?: boolean }): void {
    if (typeof prefs.soundEnabled === 'boolean') {
      this.soundEnabled = prefs.soundEnabled;
    }
    if (typeof prefs.hapticsEnabled === 'boolean') {
      this.hapticsEnabled = prefs.hapticsEnabled;
    }
  }

  getPreferences(): { soundEnabled: boolean; hapticsEnabled: boolean } {
    return {
      soundEnabled: this.soundEnabled,
      hapticsEnabled: this.hapticsEnabled,
    };
  }

  play(id: SoundEffectId): void {
    if (this.soundEnabled && typeof window !== 'undefined') {
      try {
        let howl = this.cache.get(id);
        if (!howl) {
          howl = new Howl({
            src: [SOUND_FILES[id]],
            volume: 0.65,
            preload: true,
          });
          this.cache.set(id, howl);
        }
        howl.play();
      } catch {
        // Ignore audio playback restrictions before user gesture
      }
    }

    if (
      this.hapticsEnabled &&
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      try {
        navigator.vibrate(HAPTIC_PATTERNS[id]);
      } catch {
        // Ignore unsupported environments
      }
    }
  }
}

export const gameAudio = new GameAudioManager();
