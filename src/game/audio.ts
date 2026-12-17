import {
  ambientForZone,
  musicForMode,
  sfxById,
  DEFAULT_AUDIO_SETTINGS,
  type AudioSettings,
  type MusicMode,
  type SfxId,
} from '../data/audio';

// Common audio manager: WebAudio synth SFX (no assets), ambient beds
// per zone with crossfade, adaptive soundtrack layers driven by
// combat intensity. Performance light: one noise buffer reused, few
// oscillators, scheduler ticks 4x/second. Starts on first user
// gesture (browser autoplay rules); safe to call play() before that.

export interface AudioManager {
  unlock(): void;
  play(sfxId: SfxId, gainScale?: number, pitchScale?: number): void;
  // Briefly duck music + ambience (deflect CLANG cuts through).
  duckMusicAmbient(durationSeconds: number, amount: number): void;
  setAmbientZone(zoneId: string): void;
  setMusicMode(mode: MusicMode): void;
  // 0 calm .. 1 full combat; crossfades drum/pad layers smoothly.
  setCombatIntensity(intensity: number): void;
  setSettings(settings: Partial<AudioSettings>): void;
  getSettings(): AudioSettings;
  dispose(): void;
}

export function createAudioManager(): AudioManager {
  let context: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let musicGain: GainNode | null = null;
  let sfxGain: GainNode | null = null;
  let ambientGain: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  const settings: AudioSettings = { ...DEFAULT_AUDIO_SETTINGS };

  let ambientZoneId = 'act1-forest';
  let ambientNodes: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  let ambientTimers: number[] = [];

  let musicMode: MusicMode = 'exploration';
  let combatIntensity = 0;
  let schedulerTimer: number | null = null;
  let nextBeatTime = 0;
  let beatIndex = 0;
  let padNodes: OscillatorNode[] = [];
  let padGainNode: GainNode | null = null;
  let droneNode: OscillatorNode | null = null;
  let droneGainNode: GainNode | null = null;

  function applyVolumes(): void {
    if (!context || !masterGain || !musicGain || !sfxGain || !ambientGain) {
      return;
    }
    const now = context.currentTime;
    masterGain.gain.setTargetAtTime(settings.muted ? 0 : settings.masterVolume, now, 0.05);
    musicGain.gain.setTargetAtTime(settings.musicVolume, now, 0.05);
    sfxGain.gain.setTargetAtTime(settings.sfxVolume, now, 0.05);
    ambientGain.gain.setTargetAtTime(settings.ambientVolume, now, 0.05);
  }

  function unlock(): void {
    if (context) {
      if (context.state === 'suspended') {
        void context.resume();
      }
      return;
    }
    const AudioContextConstructor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextConstructor) {
      return;
    }
    context = new AudioContextConstructor();
    masterGain = context.createGain();
    musicGain = context.createGain();
    sfxGain = context.createGain();
    ambientGain = context.createGain();
    musicGain.connect(masterGain);
    sfxGain.connect(masterGain);
    ambientGain.connect(masterGain);
    masterGain.connect(context.destination);

    // One shared 2s noise buffer for whooshes, beds, impacts.
    noiseBuffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const channel = noiseBuffer.getChannelData(0);
    for (let index = 0; index < channel.length; index += 1) {
      channel[index] = Math.random() * 2 - 1;
    }
    applyVolumes();
    startAmbient(ambientZoneId);
    startMusicScheduler();
  }

  // --- SFX synth ------------------------------------------------------

  function play(sfxId: SfxId, gainScale = 1, pitchScaleOverride?: number): void {
    if (!context || !sfxGain || !noiseBuffer || settings.muted) {
      return;
    }
    const definition = sfxById(sfxId);
    const now = context.currentTime;
    const pitchScale = (pitchScaleOverride ?? 1) * (1 + (Math.random() - 0.5) * 2 * definition.variation);
    const gain = context.createGain();
    gain.gain.setValueAtTime(definition.gain * gainScale, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + definition.durationSeconds);
    gain.connect(sfxGain);

    if (definition.recipe === 'slash-tear') {
      // Blade through flesh: fast downward noise tear, a wetter
      // lowpassed rip underneath, and a soft body thump. Deliberately
      // no pitched/metallic partials — that ring is sword-vs-sword.
      const tearSource = context.createBufferSource();
      tearSource.buffer = noiseBuffer;
      const tearFilter = context.createBiquadFilter();
      tearFilter.type = 'bandpass';
      tearFilter.Q.value = 0.9;
      tearFilter.frequency.setValueAtTime(definition.frequency * pitchScale, now);
      tearFilter.frequency.exponentialRampToValueAtTime(
        Math.max(60, (definition.frequencyEnd ?? 240) * pitchScale),
        now + definition.durationSeconds,
      );
      tearSource.connect(tearFilter).connect(gain);
      tearSource.start(now);
      tearSource.stop(now + definition.durationSeconds + 0.05);

      const wetSource = context.createBufferSource();
      wetSource.buffer = noiseBuffer;
      wetSource.playbackRate.value = 0.55;
      const wetFilter = context.createBiquadFilter();
      wetFilter.type = 'lowpass';
      wetFilter.frequency.setValueAtTime(900 * pitchScale, now);
      wetFilter.frequency.exponentialRampToValueAtTime(180, now + definition.durationSeconds);
      const wetGain = context.createGain();
      wetGain.gain.setValueAtTime(definition.gain * gainScale * 0.65, now);
      wetGain.gain.exponentialRampToValueAtTime(0.001, now + definition.durationSeconds);
      wetSource.connect(wetFilter).connect(wetGain).connect(sfxGain);
      wetSource.start(now + 0.015);
      wetSource.stop(now + definition.durationSeconds + 0.05);

      const bodyOscillator = context.createOscillator();
      bodyOscillator.type = 'sine';
      bodyOscillator.frequency.setValueAtTime(150 * pitchScale, now);
      bodyOscillator.frequency.exponentialRampToValueAtTime(58, now + definition.durationSeconds);
      const bodyGain = context.createGain();
      bodyGain.gain.setValueAtTime(definition.gain * gainScale * 0.55, now);
      bodyGain.gain.exponentialRampToValueAtTime(0.001, now + definition.durationSeconds);
      bodyOscillator.connect(bodyGain).connect(sfxGain);
      bodyOscillator.start(now);
      bodyOscillator.stop(now + definition.durationSeconds + 0.05);
    } else if (definition.recipe === 'noise-sweep') {
      const source = context.createBufferSource();
      source.buffer = noiseBuffer;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.4;
      filter.frequency.setValueAtTime(definition.frequency * pitchScale, now);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, (definition.frequencyEnd ?? definition.frequency) * pitchScale),
        now + definition.durationSeconds,
      );
      source.connect(filter).connect(gain);
      source.start(now);
      source.stop(now + definition.durationSeconds + 0.05);
    } else if (definition.recipe === 'cluster') {
      // Metallic/wooden crack: short noise burst + inharmonic partials.
      const source = context.createBufferSource();
      source.buffer = noiseBuffer;
      const filter = context.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = definition.frequency * 0.5;
      source.connect(filter).connect(gain);
      source.start(now);
      source.stop(now + definition.durationSeconds);
      [1, 1.47, 2.09].forEach((partial) => {
        if (!context) return;
        const oscillator = context.createOscillator();
        oscillator.type = 'square';
        oscillator.frequency.value = definition.frequency * partial * pitchScale;
        const partialGain = context.createGain();
        partialGain.gain.setValueAtTime(0.12 * Math.max(1, definition.gain * gainScale), now);
        partialGain.gain.exponentialRampToValueAtTime(0.001, now + definition.durationSeconds);
        oscillator.connect(partialGain).connect(sfxGain as GainNode);
        oscillator.start(now);
        oscillator.stop(now + definition.durationSeconds);
      });
    } else if (definition.recipe === 'chime') {
      // Bell-ish: fundamental + fifth + octave, long decay. Legendary
      // and level-up get an arpeggio tail.
      const notes =
        sfxId === 'loot-legendary' || sfxId === 'level-up' || sfxId === 'finisher-sting'
          ? [1, 1.5, 2, 3]
          : [1, 1.5, 2];
      notes.forEach((ratio, noteIndex) => {
        if (!context) return;
        const oscillator = context.createOscillator();
        oscillator.type = 'sine';
        oscillator.frequency.value = definition.frequency * ratio * pitchScale;
        const noteGain = context.createGain();
        const startAt = now + noteIndex * 0.09;
        noteGain.gain.setValueAtTime(definition.gain * gainScale * 0.7, startAt);
        noteGain.gain.exponentialRampToValueAtTime(
          0.001,
          startAt + definition.durationSeconds,
        );
        oscillator.connect(noteGain).connect(sfxGain as GainNode);
        oscillator.start(startAt);
        oscillator.stop(startAt + definition.durationSeconds + 0.05);
      });
    } else if (definition.recipe === 'growl') {
      const oscillator = context.createOscillator();
      oscillator.type = 'sawtooth';
      oscillator.frequency.setValueAtTime(definition.frequency * pitchScale, now);
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(30, (definition.frequencyEnd ?? definition.frequency) * pitchScale),
        now + definition.durationSeconds,
      );
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      // Growl wobble.
      const wobble = context.createOscillator();
      wobble.frequency.value = 23;
      const wobbleGain = context.createGain();
      wobbleGain.gain.value = 90;
      wobble.connect(wobbleGain).connect(filter.frequency);
      oscillator.connect(filter).connect(gain);
      oscillator.start(now);
      wobble.start(now);
      oscillator.stop(now + definition.durationSeconds);
      wobble.stop(now + definition.durationSeconds);
    } else {
      // tone / thump
      const oscillator = context.createOscillator();
      oscillator.type = definition.recipe === 'thump' ? 'sine' : 'triangle';
      oscillator.frequency.setValueAtTime(definition.frequency * pitchScale, now);
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(30, (definition.frequencyEnd ?? definition.frequency) * pitchScale),
        now + definition.durationSeconds,
      );
      oscillator.connect(gain);
      oscillator.start(now);
      oscillator.stop(now + definition.durationSeconds + 0.05);
      if (definition.recipe === 'thump' && noiseBuffer) {
        const source = context.createBufferSource();
        source.buffer = noiseBuffer;
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 500;
        const noiseGain = context.createGain();
        noiseGain.gain.setValueAtTime(definition.gain * gainScale * 0.5, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        source.connect(filter).connect(noiseGain).connect(sfxGain);
        source.start(now);
        source.stop(now + 0.12);
      }
    }
  }

  function duckMusicAmbient(durationSeconds: number, amount: number): void {
    if (!context || !musicGain || !ambientGain) {
      return;
    }
    const now = context.currentTime;
    musicGain.gain.cancelScheduledValues(now);
    ambientGain.gain.cancelScheduledValues(now);
    musicGain.gain.setTargetAtTime(settings.musicVolume * (1 - amount), now, 0.012);
    ambientGain.gain.setTargetAtTime(settings.ambientVolume * (1 - amount), now, 0.012);
    musicGain.gain.setTargetAtTime(settings.musicVolume, now + durationSeconds, 0.09);
    ambientGain.gain.setTargetAtTime(settings.ambientVolume, now + durationSeconds, 0.09);
  }

  // --- Ambient beds ---------------------------------------------------

  function startAmbient(zoneId: string): void {
    if (!context || !ambientGain || !noiseBuffer) {
      return;
    }
    const definition = ambientForZone(zoneId);
    const now = context.currentTime;
    // Crossfade out the old bed.
    if (ambientNodes) {
      const old = ambientNodes;
      old.gain.gain.setTargetAtTime(0, now, 0.8);
      window.setTimeout(() => {
        try {
          old.source.stop();
        } catch {
          // Already stopped.
        }
      }, 2600);
    }
    ambientTimers.forEach((timer) => window.clearTimeout(timer));
    ambientTimers = [];

    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = definition.bedFilterFrequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.setTargetAtTime(definition.bedGain, now, 1.2);
    source.connect(filter).connect(gain).connect(ambientGain);
    source.start();
    ambientNodes = { source, gain };

    // Scheduled one-shots (birds/bells/howls/creaks).
    definition.oneShots.forEach((oneShot) => {
      const schedule = (): void => {
        const delay =
          (oneShot.minIntervalSeconds +
            Math.random() * (oneShot.maxIntervalSeconds - oneShot.minIntervalSeconds)) *
          1000;
        const timer = window.setTimeout(() => {
          if (ambientZoneId === zoneId) {
            play(oneShot.sfxId, oneShot.gainScale);
            schedule();
          }
        }, delay);
        ambientTimers.push(timer);
      };
      schedule();
    });
  }

  function setAmbientZone(zoneId: string): void {
    if (zoneId === ambientZoneId && ambientNodes) {
      return;
    }
    ambientZoneId = zoneId;
    if (context) {
      startAmbient(zoneId);
    }
  }

  // --- Adaptive music -------------------------------------------------

  function ensurePadAndDrone(): void {
    if (!context || !musicGain) {
      return;
    }
    if (!padGainNode) {
      padGainNode = context.createGain();
      padGainNode.gain.value = 0;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      padGainNode.connect(filter).connect(musicGain);
      // Dark string pad: root + fifth + octave, slightly detuned.
      [1, 1.5, 2, 2.02].forEach((ratio) => {
        if (!context || !padGainNode) return;
        const oscillator = context.createOscillator();
        oscillator.type = 'sawtooth';
        oscillator.frequency.value = 73.42 * ratio;
        const voiceGain = context.createGain();
        voiceGain.gain.value = ratio === 1 ? 0.5 : 0.22;
        oscillator.connect(voiceGain).connect(padGainNode);
        oscillator.start();
        padNodes.push(oscillator);
        (oscillator as unknown as { ratio: number }).ratio = ratio;
      });
    }
    if (!droneNode) {
      droneGainNode = context.createGain();
      droneGainNode.gain.value = 0;
      droneNode = context.createOscillator();
      droneNode.type = 'sine';
      droneNode.frequency.value = 49;
      droneNode.connect(droneGainNode).connect(musicGain);
      droneNode.start();
    }
  }

  function playMelodyNote(frequency: number, atTime: number): void {
    if (!context || !musicGain) {
      return;
    }
    // Shakuhachi-ish: breathy sine + noise breath, slow attack.
    const oscillator = context.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(frequency * 0.985, atTime);
    oscillator.frequency.exponentialRampToValueAtTime(frequency, atTime + 0.18);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, atTime);
    gain.gain.linearRampToValueAtTime(0.14, atTime + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.001, atTime + 1.6);
    oscillator.connect(gain).connect(musicGain);
    oscillator.start(atTime);
    oscillator.stop(atTime + 1.7);
  }

  function playDrum(atTime: number, intensity: number, accent: boolean): void {
    if (!context || !musicGain) {
      return;
    }
    // Taiko pulse.
    const oscillator = context.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(accent ? 110 : 88, atTime);
    oscillator.frequency.exponentialRampToValueAtTime(45, atTime + 0.22);
    const gain = context.createGain();
    gain.gain.setValueAtTime((accent ? 0.5 : 0.32) * intensity, atTime);
    gain.gain.exponentialRampToValueAtTime(0.001, atTime + 0.3);
    oscillator.connect(gain).connect(musicGain);
    oscillator.start(atTime);
    oscillator.stop(atTime + 0.35);
  }

  function startMusicScheduler(): void {
    if (!context || schedulerTimer !== null) {
      return;
    }
    ensurePadAndDrone();
    nextBeatTime = context.currentTime + 0.1;
    beatIndex = 0;
    schedulerTimer = window.setInterval(() => {
      if (!context) {
        return;
      }
      const definition = musicForMode(musicMode);
      const beatSeconds = 60 / definition.tempoBpm;
      while (nextBeatTime < context.currentTime + 0.35) {
        const barIndex = Math.floor(beatIndex / 4);
        const chordRoot =
          definition.chordRootsHz[barIndex % definition.chordRootsHz.length];
        // Pad follows chord roots; gains crossfade with intensity.
        if (beatIndex % 4 === 0) {
          padNodes.forEach((oscillator) => {
            const ratio = (oscillator as unknown as { ratio: number }).ratio ?? 1;
            oscillator.frequency.setTargetAtTime(chordRoot * ratio, nextBeatTime, 0.4);
          });
          if (droneNode) {
            droneNode.frequency.setTargetAtTime(chordRoot / 1.5, nextBeatTime, 0.5);
          }
        }
        if (padGainNode) {
          padGainNode.gain.setTargetAtTime(
            definition.padGain * (0.7 + combatIntensity * 0.5),
            nextBeatTime,
            0.6,
          );
        }
        if (droneGainNode) {
          droneGainNode.gain.setTargetAtTime(
            definition.droneGain * (0.5 + combatIntensity),
            nextBeatTime,
            0.6,
          );
        }
        // Melody (sparse in combat, present in town/exploration).
        if (Math.random() < definition.melodyDensity * (1 - combatIntensity * 0.5)) {
          const note =
            definition.melodyScaleHz[
              Math.floor(Math.random() * definition.melodyScaleHz.length)
            ];
          playMelodyNote(note, nextBeatTime);
        }
        // Drums scale with mode + live combat intensity.
        const drumLevel = Math.max(definition.drumIntensity, combatIntensity);
        if (drumLevel > 0.15) {
          if (beatIndex % 2 === 0) {
            playDrum(nextBeatTime, drumLevel, beatIndex % 4 === 0);
          } else if (drumLevel > 0.7 && Math.random() < 0.6) {
            playDrum(nextBeatTime, drumLevel * 0.6, false);
          }
        }
        nextBeatTime += beatSeconds;
        beatIndex += 1;
      }
    }, 120);
  }

  function setMusicMode(mode: MusicMode): void {
    musicMode = mode;
  }

  function setCombatIntensity(intensity: number): void {
    combatIntensity = Math.max(0, Math.min(1, intensity));
  }

  function setSettings(partial: Partial<AudioSettings>): void {
    Object.assign(settings, partial);
    applyVolumes();
  }

  function dispose(): void {
    if (schedulerTimer !== null) {
      window.clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
    ambientTimers.forEach((timer) => window.clearTimeout(timer));
    ambientTimers = [];
    padNodes.forEach((oscillator) => {
      try {
        oscillator.stop();
      } catch {
        // Already stopped.
      }
    });
    padNodes = [];
    if (context) {
      void context.close();
      context = null;
    }
  }

  return {
    unlock,
    play,
    duckMusicAmbient,
    setAmbientZone,
    setMusicMode,
    setCombatIntensity,
    setSettings,
    getSettings: () => ({ ...settings }),
    dispose,
  };
}
