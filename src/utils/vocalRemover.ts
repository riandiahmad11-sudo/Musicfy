/**
 * Real-time 3-Band Mid-Side Center-Channel Vocal Remover using Web Audio API.
 * Suppresses center-panned lead vocals (L - R in vocal band 175Hz-4200Hz)
 * while preserving stereo accompaniment and warm center low-end bass/kick (<175Hz).
 */
class AudioVocalRemover {
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private attachedEl: HTMLAudioElement | null = null;
  private bypassGain: GainNode | null = null;
  private karaokeGain: GainNode | null = null;
  private enabled = false;

  private resumeListenerAttached = false;

  attach(audioEl: HTMLAudioElement): void {
    if (this.attachedEl === audioEl && this.ctx) {
      if (this.ctx.state !== 'running') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }

    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audioEl);

      const bypassGain = ctx.createGain();
      const karaokeGain = ctx.createGain();
      bypassGain.gain.value = this.enabled ? 0 : 1;
      karaokeGain.gain.value = this.enabled ? 1 : 0;

      // Normal direct path
      source.connect(bypassGain);
      bypassGain.connect(ctx.destination);

      // Karaoke DSP path:
      // 1) Low-frequency mono sum (< 175 Hz) preserves kick drum & bass guitar
      const bassLowpass = ctx.createBiquadFilter();
      bassLowpass.type = 'lowpass';
      bassLowpass.frequency.value = 175;
      bassLowpass.Q.value = 0.707;

      const bassGain = ctx.createGain();
      bassGain.gain.value = 0.72;
      source.connect(bassLowpass);
      bassLowpass.connect(bassGain);
      bassGain.connect(karaokeGain);

      // 2) Mid-Side Phase Cancellation (L - R) removes center-panned lead vocals
      const splitter = ctx.createChannelSplitter(2);
      const invertR = ctx.createGain();
      invertR.gain.value = -1;

      const sideSum = ctx.createGain();
      sideSum.gain.value = 1.15;

      const sideHighpass = ctx.createBiquadFilter();
      sideHighpass.type = 'highpass';
      sideHighpass.frequency.value = 175;
      sideHighpass.Q.value = 0.707;

      // Gentle dip around 2kHz sibilance/reverb tail for cleaner backing
      const vocalTailDip = ctx.createBiquadFilter();
      vocalTailDip.type = 'peaking';
      vocalTailDip.frequency.value = 2100;
      vocalTailDip.Q.value = 1.2;
      vocalTailDip.gain.value = -2.5;

      source.connect(splitter);
      splitter.connect(sideSum, 0);
      splitter.connect(invertR, 1);
      invertR.connect(sideSum);

      sideSum.connect(sideHighpass);
      sideHighpass.connect(vocalTailDip);

      // Merge side signal to both L and R comfortably (pseudo-stereo balanced output)
      const merger = ctx.createChannelMerger(2);
      const sideRightInvert = ctx.createGain();
      sideRightInvert.gain.value = -0.85;
      vocalTailDip.connect(merger, 0, 0);
      vocalTailDip.connect(sideRightInvert);
      sideRightInvert.connect(merger, 0, 1);
      merger.connect(karaokeGain);

      karaokeGain.connect(ctx.destination);

      this.ctx = ctx;
      this.source = source;
      this.attachedEl = audioEl;
      this.bypassGain = bypassGain;
      this.karaokeGain = karaokeGain;

      const tryResume = () => {
        if (this.ctx && this.ctx.state !== 'running' && this.attachedEl && !this.attachedEl.paused) {
          void this.ctx.resume().catch(() => {});
        }
      };

      ctx.onstatechange = tryResume;
      if (ctx.state !== 'running') {
        void ctx.resume().catch(() => {});
      }

      if (!this.resumeListenerAttached && typeof document !== 'undefined') {
        this.resumeListenerAttached = true;
        document.addEventListener('visibilitychange', tryResume);
        window.addEventListener('focus', tryResume);
        window.addEventListener('pageshow', tryResume);
      }
    } catch {
      // Fallback safely if browser forbids MediaElementAudioSource on cross-origin stream
    }
  }

  setEnabled(nextEnabled: boolean): void {
    this.enabled = nextEnabled;
    if (!this.ctx || !this.bypassGain || !this.karaokeGain) return;
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime;
    this.bypassGain.gain.setTargetAtTime(nextEnabled ? 0 : 1, now, 0.03);
    this.karaokeGain.gain.setTargetAtTime(nextEnabled ? 1 : 0, now, 0.03);
  }

  resumeIfNeeded(): void {
    if (this.ctx && this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {});
    }
  }
}

export const audioVocalRemover = new AudioVocalRemover();
