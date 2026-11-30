// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

/**
 * Procedural 90s SoundBlaster / chiptune SFX synthesizer using Web Audio API.
 * Zero external audio assets required.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean;

  constructor(muted = false) {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (!this.muted) {
      this.uiClick();
    }
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
    endFreq?: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  uiClick(): void {
    this.playTone(620, 0.045, 'square', 0.06, 0, 440);
  }

  eliminate(): void {
    this.playTone(340, 0.065, 'square', 0.075, 0, 170);
  }

  confirm(): void {
    this.playTone(523.25, 0.08, 'square', 0.08, 0);
    this.playTone(783.99, 0.13, 'square', 0.08, 0.06);
    this.playTone(783.99, 0.14, 'triangle', 0.07, 0.06);
  }

  clueHide(): void {
    this.playTone(480, 0.09, 'triangle', 0.09, 0, 220);
  }

  clueRestore(): void {
    this.playTone(260, 0.09, 'triangle', 0.09, 0, 520);
  }

  undo(): void {
    this.playTone(392, 0.055, 'triangle', 0.08, 0, 293.66);
  }

  hint(): void {
    this.playTone(440, 0.09, 'triangle', 0.09, 0);
    this.playTone(554.37, 0.09, 'triangle', 0.09, 0.08);
    this.playTone(659.25, 0.16, 'square', 0.07, 0.16);
  }

  error(): void {
    this.playTone(130, 0.14, 'sawtooth', 0.09, 0, 92);
    this.playTone(115, 0.18, 'square', 0.07, 0.12, 82);
  }

  victory(): void {
    const notes: [number, number, number][] = [
      [523.25, 0.0, 0.11], // C5
      [659.25, 0.1, 0.11], // E5
      [783.99, 0.2, 0.11], // G5
      [1046.5, 0.31, 0.18], // C6
      [783.99, 0.5, 0.11], // G5
      [1046.5, 0.62, 0.35], // C6
    ];
    for (const [freq, delay, dur] of notes) {
      this.playTone(freq, dur, 'square', 0.08, delay);
      this.playTone(freq / 2, dur, 'triangle', 0.08, delay);
    }
  }
}
