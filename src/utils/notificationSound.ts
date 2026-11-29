let sharedAudioCtx: AudioContext | null = null;

/**
 * Plays a gentle chime via Web Audio API with configurable volume (0..1).
 * Silently no-ops if volume <= 0, audio is unavailable, or blocked before user interaction.
 */
export function playFocusChime(
  volume = 0.6,
  phase: 'work' | 'short-break' | 'long-break' = 'work'
): void {
  if (typeof window === 'undefined') return;
  const clampedVolume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.6));
  if (clampedVolume <= 0) return;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    const ctx = sharedAudioCtx;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const notes =
      phase === 'work'
        ? [523.25, 659.25, 783.99] // C5 -> E5 -> G5 warm completion triad
        : [659.25, 523.25]; // E5 -> C5 gentle return
    const peakGain = Math.max(0.002, Math.min(0.22, clampedVolume * 0.16));

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.14;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.58);
    });
  } catch {
    // Ignore autoplay/browser audio restrictions cleanly
  }
}

/**
 * Plays a gentle two-tone chime via Web Audio API.
 * Silently no-ops if audio is unavailable or blocked before user interaction.
 */
export function playReminderChime(): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    const ctx = sharedAudioCtx;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const notes = [587.33, 880]; // D5 -> A5 gentle fifth
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.12;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  } catch {
    // Ignore autoplay/browser audio restrictions cleanly
  }
}
