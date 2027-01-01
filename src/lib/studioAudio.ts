// ============================================================================
// CAPPYLORD — src/lib/studioAudio.ts
// Real-time Web Audio synthesizer for all 5 Music Studio instruments:
//   - Piano (all 88 keys A0–C8, exact pitch, harmonic overtones + hammer)
//   - Steel Pan (Trinidad tenor pan metallic Caribbean resonance)
//   - Violin (switchable Pluck pizzicato / Bowed sustain with subtle vibrato)
//   - Hang Drum (warm resonant handpan dome tones)
//   - Guitar (6-string acoustic plucked body resonance)
// Plus metronome click and optional live microphone monitor.
// ============================================================================

import { midiToFreq, type StudioInstrument } from './studioStorage';

class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micMonitorGain: GainNode | null = null;
  private activeSustain = false;

  public ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.72;
      // Soft safety compressor prevents clipping on lush chords
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.005;
      comp.release.value = 0.14;
      this.masterGain.connect(comp);
      comp.connect(this.ctx.destination);
      this.buildNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private buildNoiseBuffer() {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 0.15);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
    }
    this.noiseBuffer = buf;
  }

  public setSustain(enabled: boolean) {
    this.activeSustain = enabled;
  }

  public setMasterVolume(vol: number) {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1, vol)), this.ctx.currentTime, 0.02);
    }
  }

  public playNote(
    instrument: StudioInstrument,
    midi: number,
    options: { velocity?: number; violinMode?: 'pluck' | 'bow'; durationSec?: number } = {}
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const freq = midiToFreq(midi);
    const vel = Math.max(0.15, Math.min(1, options.velocity ?? 0.8));

    switch (instrument) {
      case 'piano':
        this.playPiano(ctx, now, freq, midi, vel, options.durationSec);
        break;
      case 'steel_pan':
        this.playSteelPan(ctx, now, freq, vel);
        break;
      case 'violin':
        this.playViolin(ctx, now, freq, vel, options.violinMode || 'pluck', options.durationSec);
        break;
      case 'hang_drum':
        this.playHangDrum(ctx, now, freq, vel);
        break;
      case 'guitar':
        this.playGuitar(ctx, now, freq, vel);
        break;
    }
  }

  private playPiano(
    ctx: AudioContext,
    now: number,
    freq: number,
    midi: number,
    vel: number,
    durationSec?: number
  ) {
    const out = this.masterGain!;
    // Lower strings ring longer than top treble strings
    const registerDecay = Math.max(0.7, 3.4 - ((midi - 21) / 87) * 2.5);
    const sustainMult = this.activeSustain ? 1.55 : 1.0;
    const decay = Math.min(4.8, (durationSec ? Math.max(durationSec + 0.35, registerDecay * 0.65) : registerDecay) * sustainMult);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(vel * 0.42, now + 0.007);
    env.gain.exponentialRampToValueAtTime(vel * 0.19, now + 0.14);
    env.gain.exponentialRampToValueAtTime(0.0001, now + decay);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const brightness = Math.min(10000, freq * 7.5 + 900);
    lp.frequency.setValueAtTime(brightness, now);
    lp.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 2.2), now + decay * 0.7);
    lp.Q.value = 0.7;

    env.connect(lp);
    lp.connect(out);

    // Rich piano harmonic stack (slightly detuned unison + octave + 3rd harmonic)
    const partials: Array<[OscillatorType, number, number, number]> = [
      ['triangle', 1, 0.75, 0],
      ['sine', 1, 0.35, 1.8],
      ['sine', 2, 0.28, -1.2],
      ['sine', 3, midi < 72 ? 0.12 : 0.04, 0.6],
      ['sawtooth', 1, 0.09, 0.4],
    ];
    for (const [type, mult, gainVal, detune] of partials) {
      if (freq * mult > 18000) continue;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq * mult, now);
      osc.detune.setValueAtTime(detune, now);
      g.gain.setValueAtTime(gainVal, now);
      osc.connect(g);
      g.connect(env);
      osc.start(now);
      osc.stop(now + decay + 0.06);
    }

    // Subtle felt hammer transient
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(Math.min(4500, freq * 3 + 700), now);
      bp.Q.value = 1.4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(vel * 0.12, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      noise.start(now);
      noise.stop(now + 0.045);
    }
  }

  private playSteelPan(ctx: AudioContext, now: number, freq: number, vel: number) {
    const out = this.masterGain!;
    // Iconic Caribbean steel drum harmonic profile: strong fundamental, tuned octave, bright fifth+octave
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(vel * 0.44, now + 0.005);
    env.gain.exponentialRampToValueAtTime(vel * 0.16, now + 0.18);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);
    env.connect(out);

    const harmonics: Array<[number, number, number]> = [
      [1.0, 0.72, 1.35],
      [2.0, 0.36, 0.95],
      [3.0, 0.16, 0.45], // bright shimmer overtone
      [1.0035, 0.25, 1.2], // slight metallic shimmer beating
    ];
    for (const [mult, amp, dec] of harmonics) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * mult, now);
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dec);
      osc.connect(g);
      g.connect(env);
      osc.start(now);
      osc.stop(now + dec + 0.05);
    }

    // Rubber mallet ping
    if (this.noiseBuffer) {
      const hit = ctx.createBufferSource();
      hit.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(Math.min(5000, freq * 2.5), now);
      bp.Q.value = 2.6;
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(vel * 0.24, now);
      hg.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
      hit.connect(bp);
      bp.connect(hg);
      hg.connect(out);
      hit.start(now);
      hit.stop(now + 0.05);
    }
  }

  private playViolin(
    ctx: AudioContext,
    now: number,
    freq: number,
    vel: number,
    mode: 'pluck' | 'bow',
    durationSec?: number
  ) {
    const out = this.masterGain!;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(Math.min(3400, freq * 2.2), now);
    filter.Q.value = 0.85;

    const env = ctx.createGain();
    env.connect(filter);
    filter.connect(out);

    if (mode === 'pluck') {
      // Pizzicato string pluck
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(vel * 0.5, now + 0.008);
      env.gain.exponentialRampToValueAtTime(vel * 0.14, now + 0.16);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq, now);
      const g2 = ctx.createGain();
      g2.gain.value = 0.5;
      osc.connect(env);
      osc2.connect(g2);
      g2.connect(env);
      osc.start(now);
      osc2.start(now);
      osc.stop(now + 0.96);
      osc2.stop(now + 0.96);
    } else {
      // Warm expressive bowed violin with subtle vibrato
      const dur = Math.max(0.55, Math.min(2.6, durationSec ?? 1.05));
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(vel * 0.38, now + 0.14);
      env.gain.setValueAtTime(vel * 0.32, now + dur * 0.72);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.25);

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      const vib = ctx.createOscillator();
      const vibGain = ctx.createGain();
      vib.frequency.setValueAtTime(5.4, now);
      vibGain.gain.setValueAtTime(freq * 0.007, now);
      vib.connect(vibGain);
      vibGain.connect(osc.frequency);
      osc.connect(env);

      osc.start(now);
      vib.start(now);
      osc.stop(now + dur + 0.3);
      vib.stop(now + dur + 0.3);
    }
  }

  private playHangDrum(ctx: AudioContext, now: number, freq: number, vel: number) {
    const out = this.masterGain!;
    // Warm, meditative UFO handpan bloom (fundamental + octave + twelfth)
    const decay = this.activeSustain ? 3.8 : 2.8;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(vel * 0.45, now + 0.014);
    env.gain.exponentialRampToValueAtTime(vel * 0.17, now + 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    env.connect(out);

    const tones: Array<[number, number, number]> = [
      [1.0, 0.85, decay],
      [2.0, 0.28, decay * 0.65],
      [2.995, 0.12, decay * 0.4],
    ];
    for (const [mult, amp, dec] of tones) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * mult, now);
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dec);
      osc.connect(g);
      g.connect(env);
      osc.start(now);
      osc.stop(now + dec + 0.05);
    }
  }

  private playGuitar(ctx: AudioContext, now: number, freq: number, vel: number) {
    const out = this.masterGain!;
    const decay = this.activeSustain ? 2.6 : 1.75;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(5200, freq * 6.5 + 800), now);
    lp.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.6), now + decay * 0.75);
    lp.Q.value = 1.2;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(vel * 0.46, now + 0.005);
    env.gain.exponentialRampToValueAtTime(vel * 0.18, now + 0.18);
    env.gain.exponentialRampToValueAtTime(0.0001, now + decay);

    env.connect(lp);
    lp.connect(out);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, now);
    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, now);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.22, now);
    osc1.connect(env);
    osc2.connect(g2);
    g2.connect(env);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + decay + 0.05);
    osc2.stop(now + decay + 0.05);

    // Pick transient
    if (this.noiseBuffer) {
      const pick = ctx.createBufferSource();
      pick.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1200;
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(vel * 0.16, now);
      pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
      pick.connect(hp);
      hp.connect(pg);
      pg.connect(out);
      pick.start(now);
      pick.stop(now + 0.04);
    }
  }

  public playMetronomeClick(accent = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1320 : 880, now);
    g.gain.setValueAtTime(accent ? 0.16 : 0.1, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public async startMicMonitor(): Promise<{ ok: boolean; error?: string }> {
    const ctx = this.ensureContext();
    if (!ctx || !navigator.mediaDevices?.getUserMedia) {
      return { ok: false, error: 'Microphone not supported in this browser.' };
    }
    try {
      this.stopMicMonitor();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.micStream = stream;
      this.micSource = ctx.createMediaStreamSource(stream);
      this.micMonitorGain = ctx.createGain();
      this.micMonitorGain.gain.value = 0.55;
      this.micSource.connect(this.micMonitorGain);
      this.micMonitorGain.connect(ctx.destination);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Microphone permission declined.' };
    }
  }

  public stopMicMonitor(): void {
    try {
      this.micSource?.disconnect();
      this.micMonitorGain?.disconnect();
      this.micStream?.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore teardown errors
    }
    this.micSource = null;
    this.micMonitorGain = null;
    this.micStream = null;
  }
}

export const studioAudio = new StudioAudioEngine();
