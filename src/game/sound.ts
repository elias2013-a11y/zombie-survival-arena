import type { WeaponId } from './types';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.noiseBuffer && this.ctx) {
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 1.0;
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    return this.ctx;
  }

  private playNoise(
    duration: number,
    filterType: BiquadFilterType,
    frequency: number,
    gainPeak: number,
    freqEnd?: number,
    delay = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(frequency, now);
    if (freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(now);
    src.stop(now + duration + 0.02);
  }

  private playTone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    gainPeak: number,
    delay = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), now + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playShoot(weaponId: WeaponId): void {
    if (this.muted) return;
    switch (weaponId) {
      case 'assault_rifle':
        this.playNoise(0.11, 'bandpass', 1700, 0.24, 420);
        this.playTone('sawtooth', 190, 58, 0.08, 0.16);
        break;
      case 'shotgun':
        this.playNoise(0.26, 'lowpass', 1400, 0.42, 180);
        this.playTone('triangle', 150, 38, 0.19, 0.3);
        this.playTone('square', 95, 42, 0.12, 0.14);
        break;
      case 'smg':
        this.playNoise(0.07, 'highpass', 1350, 0.18, 600);
        this.playTone('square', 280, 95, 0.055, 0.11);
        break;
      case 'laser_cannon':
        this.playTone('sawtooth', 1420, 210, 0.18, 0.16);
        this.playTone('sine', 2100, 480, 0.14, 0.12);
        this.playNoise(0.09, 'bandpass', 3200, 0.1, 900);
        break;
      case 'rocket_launcher':
        this.playNoise(0.32, 'bandpass', 620, 0.3, 180);
        this.playTone('sawtooth', 130, 52, 0.24, 0.22);
        break;
      case 'heavy_mg':
        this.playNoise(0.13, 'bandpass', 1200, 0.28, 300);
        this.playTone('sawtooth', 145, 46, 0.1, 0.2);
        break;
    }
  }

  public playDryFire(): void {
    this.playTone('square', 780, 520, 0.035, 0.09);
  }

  public playReloadStart(): void {
    this.playTone('triangle', 520, 310, 0.07, 0.13, 0);
    this.playNoise(0.06, 'bandpass', 2400, 0.1, 1400, 0.08);
  }

  public playReloadComplete(): void {
    this.playTone('square', 420, 620, 0.055, 0.12, 0);
    this.playTone('triangle', 680, 960, 0.07, 0.14, 0.07);
    this.playNoise(0.05, 'highpass', 2800, 0.09, 1800, 0.06);
  }

  public playZombieHit(armored = false): void {
    if (armored) {
      this.playTone('triangle', 740, 340, 0.07, 0.12);
      this.playNoise(0.06, 'bandpass', 1800, 0.11, 600);
    } else {
      this.playNoise(0.075, 'lowpass', 950, 0.15, 220);
      this.playTone('sine', 165, 68, 0.065, 0.13);
    }
  }

  public playZombieDeath(isBrute = false): void {
    if (isBrute) {
      this.playTone('sawtooth', 110, 34, 0.36, 0.24);
      this.playNoise(0.32, 'lowpass', 480, 0.28, 90);
    } else {
      this.playTone('sawtooth', 195, 72, 0.16, 0.11);
      this.playNoise(0.11, 'lowpass', 620, 0.13, 150);
    }
  }

  public playExplosion(): void {
    this.playNoise(0.52, 'lowpass', 720, 0.48, 70);
    this.playTone('sine', 115, 26, 0.44, 0.36);
    this.playTone('sawtooth', 85, 28, 0.34, 0.18);
  }

  public playPlayerHurt(): void {
    this.playTone('sawtooth', 160, 58, 0.18, 0.24);
    this.playNoise(0.14, 'lowpass', 520, 0.2, 120);
  }

  public playPurchaseAmmo(): void {
    this.playTone('triangle', 520, 740, 0.08, 0.16, 0);
    this.playTone('triangle', 740, 1040, 0.11, 0.18, 0.08);
  }

  public playPurchaseMedikit(): void {
    this.playTone('sine', 523.25, 659.25, 0.14, 0.16, 0);
    this.playTone('sine', 659.25, 783.99, 0.14, 0.16, 0.1);
    this.playTone('sine', 783.99, 1046.5, 0.22, 0.18, 0.2);
  }

  public playError(): void {
    this.playTone('sawtooth', 190, 140, 0.13, 0.14, 0);
    this.playTone('sawtooth', 150, 110, 0.14, 0.12, 0.09);
  }

  public playMysteryStart(): void {
    const notes = [330, 392, 493.88, 587.33, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      this.playTone('triangle', freq, freq * 1.03, 0.16, 0.14, idx * 0.075);
    });
  }

  public playMysteryTick(step: number): void {
    const base = 460 + (step % 5) * 65;
    this.playTone('square', base, base * 0.9, 0.04, 0.07);
  }

  public playMysteryReveal(): void {
    this.playTone('triangle', 523.25, 523.25, 0.26, 0.18, 0);
    this.playTone('triangle', 659.25, 659.25, 0.26, 0.18, 0.06);
    this.playTone('triangle', 783.99, 783.99, 0.34, 0.2, 0.12);
    this.playTone('sine', 1046.5, 1046.5, 0.44, 0.18, 0.18);
  }

  public playWaveStart(): void {
    this.playTone('sawtooth', 110, 98, 0.55, 0.17, 0);
    this.playTone('sawtooth', 146.83, 138.59, 0.65, 0.14, 0.12);
  }

  public playGameOver(): void {
    this.playTone('sawtooth', 220, 165, 0.35, 0.18, 0);
    this.playTone('sawtooth', 165, 110, 0.42, 0.18, 0.26);
    this.playTone('sine', 110, 55, 0.72, 0.22, 0.54);
  }
}

export const soundEngine = new SoundEngine();
