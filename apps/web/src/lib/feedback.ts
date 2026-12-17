/**
 * Multimodal HCI feedback (beep + vibrate) so warehouse counters confirm scans
 * without staring constantly at the phone screen.
 */
export function playScanFeedback(kind: 'success' | 'error' = 'success'): void {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(kind === 'success' ? 60 : [80, 40, 80]);
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'success' ? 'sine' : 'sawtooth';
    osc.frequency.value = kind === 'success' ? 920 : 280;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (kind === 'success' ? 0.1 : 0.22));
  } catch {
    // Ignore audio context restrictions
  }
}
