export type AmbientSoundscapeId = 'off' | 'rain' | 'brown' | 'breeze' | 'warm-hum';

export const AMBIENT_SOUNDSCAPES: ReadonlyArray<{
  id: AmbientSoundscapeId;
  label: string;
  hint: string;
}> = [
  { id: 'off', label: 'Silence', hint: 'Audio off' },
  { id: 'rain', label: 'Rain', hint: 'Soft steady rainfall' },
  { id: 'brown', label: 'Brown', hint: 'Deep low-frequency rumble' },
  { id: 'breeze', label: 'Breeze', hint: 'Filtered wind through leaves' },
  { id: 'warm-hum', label: 'Drone', hint: 'Warm harmonic fifth' },
];

interface ActiveSoundGraph {
  ctx: AudioContext;
  masterGain: GainNode;
  cleanup: () => void;
  preset: AmbientSoundscapeId;
}

let activeGraph: ActiveSoundGraph | null = null;

function createNoiseBuffer(ctx: AudioContext, color: 'pink' | 'brown'): AudioBuffer {
  const seconds = 2;
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  if (color === 'brown') {
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = lastOut * 3.2;
    }
  } else {
    // Soft pink/textured noise
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.96300 * b1 + white * 0.2965164;
      b2 = 0.57000 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.14;
    }
  }

  return buffer;
}

export function stopAmbientSoundscape(): void {
  if (!activeGraph) return;
  const graph = activeGraph;
  activeGraph = null;
  try {
    const now = graph.ctx.currentTime;
    graph.masterGain.gain.cancelScheduledValues(now);
    graph.masterGain.gain.setTargetAtTime(0.0001, now, 0.08);
    window.setTimeout(() => {
      try {
        graph.cleanup();
      } catch {
        // ignore audio node teardown issues
      }
    }, 260);
  } catch {
    try {
      graph.cleanup();
    } catch {
      // ignore
    }
  }
}

export function setAmbientSoundscapeVolume(volume: number): void {
  if (!activeGraph) return;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.35));
  try {
    const now = activeGraph.ctx.currentTime;
    activeGraph.masterGain.gain.setTargetAtTime(clamped * 0.24, now, 0.06);
  } catch {
    // ignore
  }
}

export function startAmbientSoundscape(
  preset: AmbientSoundscapeId,
  volume = 0.35
): boolean {
  if (typeof window === 'undefined') return false;
  if (preset === 'off') {
    stopAmbientSoundscape();
    return true;
  }

  if (activeGraph && activeGraph.preset === preset) {
    setAmbientSoundscapeVolume(volume);
    return true;
  }

  stopAmbientSoundscape();

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return false;

  try {
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const masterGain = ctx.createGain();
    const clampedVol = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.35));
    const now = ctx.currentTime;
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(Math.max(0.002, clampedVol * 0.24), now + 0.35);
    masterGain.connect(ctx.destination);

    const stopCallbacks: Array<() => void> = [];

    if (preset === 'warm-hum') {
      const freqs = [130.81, 196.0, 261.63]; // C3, G3, C4 warm open fifth
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, now);
      filter.connect(masterGain);

      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const oscGain = ctx.createGain();
        osc.type = idx === 1 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f, now);
        oscGain.gain.setValueAtTime(idx === 0 ? 0.36 : 0.16, now);
        osc.connect(oscGain);
        oscGain.connect(filter);
        osc.start(now);
        stopCallbacks.push(() => {
          osc.stop();
          osc.disconnect();
          oscGain.disconnect();
        });
      });

      stopCallbacks.push(() => filter.disconnect());
    } else {
      const buffer = createNoiseBuffer(ctx, preset === 'brown' ? 'brown' : 'pink');
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      if (preset === 'brown') {
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(240, now);
        filter.Q.setValueAtTime(0.7, now);
      } else if (preset === 'rain') {
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1150, now);
        filter.Q.setValueAtTime(0.45, now);
      } else {
        // Breeze with slow LFO filter sweep
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(520, now);
        filter.Q.setValueAtTime(1.1, now);
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(0.11, now);
        lfoGain.gain.setValueAtTime(210, now);
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start(now);
        stopCallbacks.push(() => {
          lfo.stop();
          lfo.disconnect();
          lfoGain.disconnect();
        });
      }

      source.connect(filter);
      filter.connect(masterGain);
      source.start(now);

      stopCallbacks.push(() => {
        source.stop();
        source.disconnect();
        filter.disconnect();
      });
    }

    activeGraph = {
      ctx,
      masterGain,
      preset,
      cleanup: () => {
        stopCallbacks.forEach((fn) => {
          try {
            fn();
          } catch {
            // ignore
          }
        });
        masterGain.disconnect();
        void ctx.close().catch(() => {});
      },
    };
    return true;
  } catch {
    return false;
  }
}
