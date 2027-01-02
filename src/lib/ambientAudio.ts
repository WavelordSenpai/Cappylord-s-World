// ============================================================================
// CAPPYLORD — src/lib/ambientAudio.ts
// Calm procedural Web Audio ambient soundscapes per world region + gentle
// boat / plane / train transit chime. Starts muted until user toggles Sound On.
// ============================================================================

import type { TravelMode, WorldRegion } from './worldData';

class AmbientSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private padOscA: OscillatorNode | null = null;
  private padOscB: OscillatorNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private noiseGain: GainNode | null = null;
  private padGain: GainNode | null = null;
  private enabled = false;
  private currentRegion: WorldRegion = 'island';
  private chirpTimer: number | null = null;

  public isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext() {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(ctx.destination);

    // Subtle filtered airy noise buffer (ocean waves, wind, city hum, snow hush)
    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.025 * white) / 1.025;
      data[i] = lastOut * 2.4;
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = buffer;
    noiseSource.loop = true;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = 420;

    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.14;

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(masterGain);
    noiseSource.start();

    // Very soft harmonic pad
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 600;

    const padGain = ctx.createGain();
    padGain.gain.value = 0.035;

    const padOscA = ctx.createOscillator();
    const padOscB = ctx.createOscillator();
    padOscA.type = 'sine';
    padOscB.type = 'triangle';
    padOscA.frequency.value = 174.61; // F3 warm island drone
    padOscB.frequency.value = 261.63; // C4 fifth

    padOscA.connect(padFilter);
    padOscB.connect(padFilter);
    padFilter.connect(padGain);
    padGain.connect(masterGain);

    padOscA.start();
    padOscB.start();

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.noiseSource = noiseSource;
    this.noiseFilter = noiseFilter;
    this.noiseGain = noiseGain;
    this.padOscA = padOscA;
    this.padOscB = padOscB;
    this.padFilter = padFilter;
    this.padGain = padGain;
  }

  public setEnabled(on: boolean) {
    this.enabled = on;
    if (on) {
      this.ensureContext();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.applyRegionTone(this.currentRegion);
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.55, this.ctx.currentTime, 0.35);
      }
      this.startAmbientAccents();
    } else {
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.25);
      }
      this.stopAmbientAccents();
    }
  }

  public setRegion(region: WorldRegion) {
    this.currentRegion = region;
    if (this.enabled && this.ctx) {
      this.applyRegionTone(region);
    }
  }

  private applyRegionTone(region: WorldRegion) {
    if (!this.ctx || !this.noiseFilter || !this.noiseGain || !this.padOscA || !this.padOscB || !this.padGain) return;
    const now = this.ctx.currentTime;
    if (region === 'city') {
      this.noiseFilter.frequency.setTargetAtTime(320, now, 0.6);
      this.noiseGain.gain.setTargetAtTime(0.18, now, 0.6);
      this.padOscA.frequency.setTargetAtTime(220, now, 0.6);
      this.padOscB.frequency.setTargetAtTime(329.63, now, 0.6);
      this.padGain.gain.setTargetAtTime(0.055, now, 0.6);
    } else if (region === 'beach_country') {
      // Costa Azul: open breezy surf + sunny warm major fifth
      this.noiseFilter.frequency.setTargetAtTime(640, now, 0.6);
      this.noiseGain.gain.setTargetAtTime(0.28, now, 0.6);
      this.padOscA.frequency.setTargetAtTime(196.0, now, 0.6); // G3
      this.padOscB.frequency.setTargetAtTime(293.66, now, 0.6); // D4
      this.padGain.gain.setTargetAtTime(0.055, now, 0.6);
    } else if (region === 'mountain_country') {
      // Andes Ridge: crisp airy pine wind + calm open drone
      this.noiseFilter.frequency.setTargetAtTime(520, now, 0.6);
      this.noiseGain.gain.setTargetAtTime(0.24, now, 0.6);
      this.padOscA.frequency.setTargetAtTime(146.83, now, 0.6); // D3
      this.padOscB.frequency.setTargetAtTime(220.0, now, 0.6); // A3
      this.padGain.gain.setTargetAtTime(0.058, now, 0.6);
    } else if (region === 'snow_country') {
      // Frosthaven: hushed winter breeze + crystalline high fifth
      this.noiseFilter.frequency.setTargetAtTime(760, now, 0.6);
      this.noiseGain.gain.setTargetAtTime(0.16, now, 0.6);
      this.padOscA.frequency.setTargetAtTime(261.63, now, 0.6); // C4
      this.padOscB.frequency.setTargetAtTime(392.0, now, 0.6); // G4
      this.padGain.gain.setTargetAtTime(0.05, now, 0.6);
    } else {
      this.noiseFilter.frequency.setTargetAtTime(480, now, 0.6);
      this.noiseGain.gain.setTargetAtTime(0.22, now, 0.6);
      this.padOscA.frequency.setTargetAtTime(174.61, now, 0.6);
      this.padOscB.frequency.setTargetAtTime(261.63, now, 0.6);
      this.padGain.gain.setTargetAtTime(0.06, now, 0.6);
    }
  }

  private playSoftNote(freq: number, dur = 0.25, gainLevel = 0.04, type: OscillatorType = 'sine') {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gainLevel, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  private startAmbientAccents() {
    this.stopAmbientAccents();
    this.chirpTimer = window.setInterval(() => {
      if (!this.enabled || !this.ctx) return;
      if (this.currentRegion === 'island') {
        if (Math.random() < 0.55) {
          this.playSoftNote(880 + Math.random() * 440, 0.14, 0.032, 'sine');
          setTimeout(() => this.playSoftNote(1180 + Math.random() * 320, 0.16, 0.025, 'sine'), 140);
        }
      } else if (this.currentRegion === 'city') {
        if (Math.random() < 0.45) {
          this.playSoftNote(587.33, 0.42, 0.036, 'triangle');
          setTimeout(() => this.playSoftNote(783.99, 0.5, 0.028, 'triangle'), 180);
        }
      } else if (this.currentRegion === 'beach_country') {
        if (Math.random() < 0.5) {
          // Soft coastal gull/steel-pan ping
          this.playSoftNote(659.25, 0.35, 0.03, 'sine');
          setTimeout(() => this.playSoftNote(783.99, 0.42, 0.024, 'sine'), 220);
        }
      } else if (this.currentRegion === 'mountain_country') {
        if (Math.random() < 0.48) {
          // Gentle alpine flute fifth
          this.playSoftNote(440, 0.65, 0.034, 'triangle');
          setTimeout(() => this.playSoftNote(587.33, 0.72, 0.024, 'sine'), 280);
        }
      } else if (this.currentRegion === 'snow_country') {
        if (Math.random() < 0.52) {
          // Sparkling winter celesta chime
          this.playSoftNote(1046.5, 0.48, 0.028, 'sine');
          setTimeout(() => this.playSoftNote(1318.5, 0.62, 0.02, 'sine'), 210);
        }
      }
    }, 4200);
  }

  private stopAmbientAccents() {
    if (this.chirpTimer !== null) {
      window.clearInterval(this.chirpTimer);
      this.chirpTimer = null;
    }
  }

  public playTravelCue(mode: TravelMode) {
    if (!this.enabled || !this.ctx) return;
    if (mode === 'boat') {
      this.playSoftNote(196, 0.75, 0.05, 'triangle');
      setTimeout(() => this.playSoftNote(246.94, 0.8, 0.04, 'triangle'), 240);
    } else if (mode === 'train') {
      this.playSoftNote(523.25, 0.3, 0.045, 'triangle');
      setTimeout(() => this.playSoftNote(659.25, 0.35, 0.045, 'triangle'), 180);
      setTimeout(() => this.playSoftNote(523.25, 0.4, 0.035, 'triangle'), 360);
    } else {
      this.playSoftNote(392, 0.6, 0.04, 'sine');
      setTimeout(() => this.playSoftNote(523.25, 0.7, 0.04, 'sine'), 200);
      setTimeout(() => this.playSoftNote(783.99, 0.9, 0.035, 'sine'), 420);
    }
  }

  public dispose() {
    this.stopAmbientAccents();
    if (this.noiseSource) {
      try {
        this.noiseSource.stop();
      } catch {
        // ignore
      }
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }
}

export const ambientAudio = new AmbientSoundscapeEngine();
