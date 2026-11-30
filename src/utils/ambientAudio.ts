export type AmbientSoundId = 'off' | 'rain' | 'brown' | 'wind' | 'binaural';

export interface AmbientSoundOption {
  id: AmbientSoundId;
  label: string;
  hint: string;
}

export const AMBIENT_SOUND_OPTIONS: readonly AmbientSoundOption[] = [
  { id: 'off', label: 'Off', hint: 'Silence' },
  { id: 'rain', label: 'Rain', hint: 'Soft rainfall' },
  { id: 'brown', label: 'Brown', hint: 'Deep warm noise' },
  { id: 'wind', label: 'Wind', hint: 'Gentle breeze' },
  { id: 'binaural', label: '40Hz', hint: 'Gamma focus tone' },
];

interface ActiveNodes {
  masterGain: GainNode;
  sources: Array<{ stop: () => void; disconnect: () => void }>;
  nodes: AudioNode[];
  lfoTimer?: number;
}

let ambientCtx: AudioContext | null = null;
let currentNodes: ActiveNodes | null = null;
let currentPreset: AmbientSoundId = 'off';

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!ambientCtx || ambientCtx.state === 'closed') {
    ambientCtx = new AudioCtx();
  }
  if (ambientCtx.state === 'suspended') {
    void ambientCtx.resume().catch(() => {});
  }
  return ambientCtx;
}

function createNoiseBuffer(
  ctx: AudioContext,
  kind: 'pink' | 'brown' | 'white',
  durationSec = 4
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    if (kind === 'white') {
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    } else if (kind === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.2;
      }
    } else {
      // Voss-McCartney approximation for smooth pink noise
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
        b6 = white * 0.115926;
      }
    }
  }
  return buffer;
}

export function stopAmbientSound(): void {
  if (!currentNodes) {
    currentPreset = 'off';
    return;
  }
  const nodesToTearDown = currentNodes;
  currentNodes = null;
  currentPreset = 'off';

  if (nodesToTearDown.lfoTimer !== undefined && typeof window !== 'undefined') {
    window.clearInterval(nodesToTearDown.lfoTimer);
  }

  const ctx = ambientCtx;
  if (ctx && ctx.state !== 'closed') {
    try {
      const now = ctx.currentTime;
      nodesToTearDown.masterGain.gain.cancelScheduledValues(now);
      nodesToTearDown.masterGain.gain.setTargetAtTime(0.0001, now, 0.08);
    } catch {
      // ignore fade error
    }
  }

  window.setTimeout(() => {
    for (const src of nodesToTearDown.sources) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
      try {
        src.disconnect();
      } catch {
        // already disconnected
      }
    }
    for (const node of nodesToTearDown.nodes) {
      try {
        node.disconnect();
      } catch {
        // already disconnected
      }
    }
  }, 260);
}

export function setAmbientSoundVolume(volume: number): void {
  if (!currentNodes || !ambientCtx || ambientCtx.state === 'closed') return;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.35));
  const scaled = clamped * 0.32;
  try {
    currentNodes.masterGain.gain.setTargetAtTime(
      Math.max(0.0001, scaled),
      ambientCtx.currentTime,
      0.06
    );
  } catch {
    // ignore gain update failures
  }
}

export function startAmbientSound(preset: AmbientSoundId, volume = 0.35): void {
  if (preset === 'off') {
    stopAmbientSound();
    return;
  }

  if (currentPreset === preset && currentNodes) {
    setAmbientSoundVolume(volume);
    return;
  }

  stopAmbientSound();

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const masterGain = ctx.createGain();
    const clampedVol = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.35));
    const targetGain = Math.max(0.0001, clampedVol * 0.32);
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    masterGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.25);
    masterGain.connect(ctx.destination);

    const sources: Array<{ stop: () => void; disconnect: () => void }> = [];
    const nodes: AudioNode[] = [masterGain];
    let lfoTimer: number | undefined;

    if (preset === 'rain') {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 'pink', 5);
      src.loop = true;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 1850;
      lowpass.Q.value = 0.5;

      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 240;

      src.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(masterGain);
      src.start();
      sources.push(src);
      nodes.push(highpass, lowpass);
    } else if (preset === 'brown') {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 'brown', 5);
      src.loop = true;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 420;
      lowpass.Q.value = 0.7;

      src.connect(lowpass);
      lowpass.connect(masterGain);
      src.start();
      sources.push(src);
      nodes.push(lowpass);
    } else if (preset === 'wind') {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 'pink', 6);
      src.loop = true;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.value = 460;
      bandpass.Q.value = 2.2;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.08;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 210;

      lfo.connect(lfoGain);
      lfoGain.connect(bandpass.frequency);

      src.connect(bandpass);
      bandpass.connect(masterGain);
      src.start();
      lfo.start();
      sources.push(src, lfo);
      nodes.push(bandpass, lfoGain);
    } else if (preset === 'binaural') {
      // Soft 200Hz / 240Hz stereo binaural 40Hz focus beat + warm sub-bed
      const oscLeft = ctx.createOscillator();
      const oscRight = ctx.createOscillator();
      oscLeft.type = 'sine';
      oscRight.type = 'sine';
      oscLeft.frequency.value = 200;
      oscRight.frequency.value = 240;

      const toneGain = ctx.createGain();
      toneGain.gain.value = 0.16;

      if (typeof ctx.createStereoPanner === 'function') {
        const panL = ctx.createStereoPanner();
        const panR = ctx.createStereoPanner();
        panL.pan.value = -0.85;
        panR.pan.value = 0.85;
        oscLeft.connect(panL);
        oscRight.connect(panR);
        panL.connect(toneGain);
        panR.connect(toneGain);
        nodes.push(panL, panR);
      } else {
        oscLeft.connect(toneGain);
        oscRight.connect(toneGain);
      }

      const bed = ctx.createBufferSource();
      bed.buffer = createNoiseBuffer(ctx, 'brown', 4);
      bed.loop = true;
      const bedFilter = ctx.createBiquadFilter();
      bedFilter.type = 'lowpass';
      bedFilter.frequency.value = 260;
      const bedGain = ctx.createGain();
      bedGain.gain.value = 0.45;

      bed.connect(bedFilter);
      bedFilter.connect(bedGain);
      bedGain.connect(masterGain);
      toneGain.connect(masterGain);

      oscLeft.start();
      oscRight.start();
      bed.start();
      sources.push(oscLeft, oscRight, bed);
      nodes.push(toneGain, bedFilter, bedGain);
    }

    currentNodes = { masterGain, sources, nodes, lfoTimer };
    currentPreset = preset;
  } catch {
    // Gracefully ignore browser audio restrictions
  }
}
