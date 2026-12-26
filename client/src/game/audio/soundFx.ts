/**
 * Zero-dependency Web Audio API retro RPG synthesizer for RITMON.
 * Produces distinct punchy sound effects for every attack element, physical tackle,
 * Ritmon summon, healing, grass rustle, wild ambush, quest acceptance, and victory!
 */

class SoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'square',
    volume = 0.14,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoise(duration: number, volume = 0.14, filterFreq = 1200, filterType: BiquadFilterType = 'bandpass', delay = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  /** Plays a unique signature sound effect based on move element & category! */
  public playAttack(moveType: string, category: 'physical' | 'special' | 'status'): void {
    if (category === 'status') {
      this.playTone(360, 540, 0.12, 'triangle', 0.13, 0);
      this.playTone(540, 810, 0.18, 'triangle', 0.14, 0.11);
      return;
    }

    const t = moveType.toLowerCase();

    if (category === 'physical') {
      // Rush whoosh + punchy thud impact
      this.playNoise(0.14, 0.12, 900, 'highpass', 0);
      this.playTone(210, 75, 0.14, 'sawtooth', 0.18, 0.11);
      this.playNoise(0.16, 0.2, 420, 'lowpass', 0.12);
    }

    switch (t) {
      case 'fire':
        // Roaring flame blast
        this.playNoise(0.32, 0.2, 650, 'lowpass', 0.04);
        this.playTone(280, 110, 0.26, 'sawtooth', 0.15, 0.05);
        this.playNoise(0.22, 0.14, 1800, 'bandpass', 0.12);
        break;
      case 'water':
        // Bubbling hydro splash
        this.playTone(320, 760, 0.12, 'sine', 0.14, 0);
        this.playTone(580, 260, 0.16, 'sine', 0.14, 0.09);
        this.playNoise(0.26, 0.18, 1600, 'bandpass', 0.08);
        break;
      case 'grass':
      case 'poison':
        // Crisp razor leaf whip / toxic hiss
        this.playTone(720, 340, 0.1, 'triangle', 0.14, 0);
        this.playNoise(0.2, 0.14, 2400, 'highpass', 0.05);
        this.playTone(580, 240, 0.13, 'sawtooth', 0.11, 0.11);
        break;
      case 'electric':
        // High-voltage thunder crackle
        this.playTone(1240, 440, 0.06, 'square', 0.14, 0);
        this.playTone(980, 1680, 0.07, 'square', 0.15, 0.06);
        this.playTone(1500, 320, 0.14, 'sawtooth', 0.14, 0.13);
        this.playNoise(0.16, 0.14, 3400, 'highpass', 0.04);
        break;
      case 'ice':
        // Crystalline chime shatter
        this.playTone(1320, 1760, 0.11, 'sine', 0.13, 0);
        this.playTone(1760, 2093, 0.14, 'triangle', 0.13, 0.08);
        this.playNoise(0.16, 0.11, 4200, 'highpass', 0.12);
        break;
      case 'shadow':
      case 'void':
      case 'ghost':
        // Eerie dark void pulse
        this.playTone(420, 130, 0.28, 'sawtooth', 0.14, 0);
        this.playTone(310, 95, 0.3, 'triangle', 0.15, 0.07);
        break;
      case 'rock':
      case 'metal':
      case 'earth':
        // Heavy crunch / metallic clang
        this.playTone(165, 58, 0.22, 'square', 0.19, 0.04);
        this.playNoise(0.24, 0.2, 500, 'lowpass', 0.04);
        break;
      case 'dragon':
        // Deep elemental roar
        this.playTone(260, 88, 0.34, 'sawtooth', 0.18, 0);
        this.playTone(520, 195, 0.28, 'square', 0.12, 0.05);
        this.playNoise(0.26, 0.15, 950, 'bandpass', 0.06);
        break;
      case 'wind':
      case 'flying':
        // High gust swoosh
        this.playNoise(0.28, 0.15, 2200, 'bandpass', 0);
        this.playTone(620, 980, 0.18, 'sine', 0.11, 0.03);
        break;
      default:
        // Classic crisp RPG impact
        if (category !== 'physical') {
          this.playTone(480, 220, 0.16, 'square', 0.14, 0);
          this.playNoise(0.12, 0.14, 1100, 'bandpass', 0.05);
        }
        break;
    }
  }

  public playHit(superEffective = false): void {
    if (superEffective) {
      this.playTone(540, 150, 0.16, 'sawtooth', 0.18, 0);
      this.playTone(880, 260, 0.18, 'square', 0.16, 0.06);
      this.playNoise(0.18, 0.2, 800, 'lowpass', 0.02);
    } else {
      this.playTone(230, 85, 0.13, 'square', 0.16, 0);
      this.playNoise(0.11, 0.14, 650, 'lowpass', 0.01);
    }
  }

  /** Classic Rit Orb throw + summon pop chime when sending out your Ritmon! */
  public playSummon(): void {
    this.playTone(320, 680, 0.14, 'sine', 0.12, 0);
    this.playTone(523, 784, 0.11, 'triangle', 0.15, 0.16);
    this.playTone(784, 1046, 0.18, 'square', 0.13, 0.26);
  }

  public playHeal(): void {
    this.playTone(523, 523, 0.1, 'triangle', 0.13, 0);
    this.playTone(659, 659, 0.1, 'triangle', 0.13, 0.1);
    this.playTone(784, 784, 0.12, 'triangle', 0.14, 0.2);
    this.playTone(1046, 1046, 0.22, 'triangle', 0.15, 0.32);
  }

  public playVictory(): void {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, idx) => {
      this.playTone(n, n, idx === 3 ? 0.32 : 0.12, 'square', 0.12, idx * 0.11);
    });
  }

  public playAmbush(fierce = false): void {
    if (fierce) {
      this.playTone(660, 880, 0.09, 'sawtooth', 0.16, 0);
      this.playTone(880, 440, 0.12, 'sawtooth', 0.16, 0.1);
      this.playTone(990, 330, 0.2, 'square', 0.16, 0.22);
    } else {
      this.playTone(520, 880, 0.09, 'square', 0.13, 0);
      this.playTone(740, 1100, 0.14, 'square', 0.13, 0.1);
    }
  }

  public playGrassRustle(): void {
    this.playNoise(0.07, 0.05, 2800, 'highpass', 0);
  }

  public playUiConfirm(): void {
    this.playTone(620, 860, 0.08, 'triangle', 0.11, 0);
  }

  /** Terrifying Boss Ritmon Roar — layered deep monster growl, screech, and sub-bass rumble! */
  public playBossRoar(): void {
    // Sub-bass floor tremor
    this.playTone(95, 38, 0.85, 'sawtooth', 0.24, 0);
    this.playTone(142, 52, 0.78, 'square', 0.16, 0.04);
    // Piercing draconic monster screech sweep
    this.playTone(460, 760, 0.16, 'sawtooth', 0.18, 0.03);
    this.playTone(760, 210, 0.56, 'sawtooth', 0.22, 0.18);
    this.playTone(540, 145, 0.52, 'square', 0.14, 0.22);
    // Breath roar turbulence
    this.playNoise(0.75, 0.24, 920, 'bandpass', 0.05);
    this.playNoise(0.55, 0.18, 420, 'lowpass', 0.22);
  }

  public playQuestComplete(): void {
    const notes = [440, 554, 659, 880, 1108];
    notes.forEach((n, idx) => {
      this.playTone(n, n, idx === 4 ? 0.36 : 0.1, 'triangle', 0.15, idx * 0.09);
    });
  }
}

export const soundFx = new SoundEngine();
