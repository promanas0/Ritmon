/**
 * RITMON — Dynamic English RPG Voice Pack Engine
 * Speaks trainer battle calls ("Firebud, I choose you!", "Use Fire Blast!"),
 * boss/trainer taunts, and NPC mission dialogues aloud in English with
 * character-matched voice casting (Hero, King, War Lord, Void Boss, Queen/Nurse, Child, Elder).
 */

export type VoiceRole = 'hero' | 'king' | 'warlord' | 'boss' | 'female' | 'child' | 'elder' | 'rival';

const STORAGE_KEY = 'ritmon_voice_pack_v1';

interface RoleTuning {
  pitch: number;
  rate: number;
  volume: number;
  preferFemale?: boolean;
  preferUkMale?: boolean;
  preferMale?: boolean;
}

const ROLE_PROFILES: Record<VoiceRole, RoleTuning> = {
  hero: { pitch: 1.08, rate: 1.08, volume: 0.95, preferMale: true },
  king: { pitch: 0.78, rate: 0.91, volume: 0.96, preferUkMale: true },
  warlord: { pitch: 0.66, rate: 0.96, volume: 0.98, preferMale: true },
  boss: { pitch: 0.42, rate: 0.84, volume: 1.0, preferMale: true },
  female: { pitch: 1.18, rate: 1.0, volume: 0.94, preferFemale: true },
  child: { pitch: 1.38, rate: 1.06, volume: 0.94, preferFemale: true },
  elder: { pitch: 0.84, rate: 0.92, volume: 0.94, preferUkMale: true },
  rival: { pitch: 1.0, rate: 1.12, volume: 0.94, preferMale: true },
};

function sanitizeForSpeech(raw: string): string {
  return raw
    // Strip leading "Speaker Name: " prefix if present so the speaker doesn't read their own name aloud
    .replace(/^[A-Za-z0-9'’.\s&-]{2,36}:\s*/g, '')
    // Remove emojis, symbols, and pictographs
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ')
    // Normalize RPG abbreviations so TTS pronounces them cleanly
    .replace(/\bLV\.?\s*(\d+)/gi, 'Level $1')
    .replace(/\bHP\b/g, 'H P')
    .replace(/\bXP\b/g, 'E X P')
    .replace(/\bEXP\b/g, 'experience')
    .replace(/\b1F\b/g, 'first floor')
    .replace(/\b2F\b/g, 'second floor')
    .replace(/[·•|—–]/g, ', ')
    .replace(/\n+/g, '. ')
    .replace(/!{2,}/g, '!')
    .replace(/\?{2,}/g, '?')
    .replace(/\s+/g, ' ')
    .trim();
}

export function inferVoiceRole(speakerTitle: string, body = ''): VoiceRole {
  const s = `${speakerTitle} ${body.slice(0, 60)}`.toLowerCase();
  if (/void ritmon|boss|guardian|ghosty|ghost|haunting|monster|pack/.test(s)) return 'boss';
  if (/king\s+aldric|ruler of crownvale|royal throne/.test(s)) return 'king';
  if (/war lord|general|commander|guard captain|forester/.test(s)) return 'warlord';
  if (/princess|anya|meera|toby|little boy|little girl|\bsam\b|child/.test(s)) return 'child';
  if (/queen|nurse|mira|aria|guide|innkeeper|mom|elena/.test(s)) return 'female';
  if (/professor|elmwood|farmer|thomas|gravekeeper|silas|woodcutter|garin|fisherman|corin|master|vance|steward|librarian|torch|elder/.test(s)) {
    return 'elder';
  }
  if (/rival|kai|duelist|trainer|scout/.test(s)) return 'rival';
  return 'elder';
}

class VoicePackEngine {
  private enabled = true;
  private voices: SpeechSynthesisVoice[] = [];
  private listeners = new Set<() => void>();
  private callCounter = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved === 'off') this.enabled = false;
      } catch {
        // ignore storage errors
      }
      if ('speechSynthesis' in window) {
        this.refreshVoices();
        window.speechSynthesis.addEventListener?.('voiceschanged', () => this.refreshVoices());
      }
    }
  }

  private refreshVoices(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const all = window.speechSynthesis.getVoices() || [];
    if (all.length > 0) this.voices = all;
  }

  public isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    try {
      localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off');
    } catch {
      // ignore storage errors
    }
    if (!next) this.stop();
    for (const fn of this.listeners) fn();
  }

  public toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  public stop(): void {
    if (!this.isSupported()) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }

  private pickVoice(role: VoiceRole): SpeechSynthesisVoice | null {
    if (this.voices.length === 0) this.refreshVoices();
    const en = this.voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
    if (en.length === 0) return null;

    const tuning = ROLE_PROFILES[role];
    const find = (re: RegExp) => en.find((v) => re.test(`${v.name} ${v.lang}`));

    if (tuning.preferFemale) {
      return (
        find(/google us english|aria|jenny|zira|samantha|victoria|susan|female|sonia|libby|karen/i) ??
        find(/en-US/i) ??
        en[0]
      );
    }
    if (tuning.preferUkMale) {
      return (
        find(/google uk english male|daniel|george|ryan|arthur|en-GB.*male/i) ??
        find(/guy|david|mark|alex|male/i) ??
        find(/en-GB/i) ??
        en[0]
      );
    }
    if (tuning.preferMale) {
      return (
        find(/google uk english male|guy|david|mark|alex|daniel|male/i) ??
        find(/google us english/i) ??
        find(/en-US/i) ??
        en[0]
      );
    }
    return find(/google us english|en-US/i) ?? en[0];
  }

  public speak(text: string, role: VoiceRole = 'hero', interrupt = true): void {
    if (!this.enabled || !this.isSupported()) return;
    const clean = sanitizeForSpeech(text);
    if (!clean) return;

    try {
      const synth = window.speechSynthesis;
      if (interrupt) synth.cancel();

      const utter = new SpeechSynthesisUtterance(clean);
      const tuning = ROLE_PROFILES[role];
      const chosen = this.pickVoice(role);
      if (chosen) utter.voice = chosen;
      utter.lang = chosen?.lang || 'en-US';
      utter.pitch = tuning.pitch;
      utter.rate = tuning.rate;
      utter.volume = tuning.volume;
      synth.speak(utter);
    } catch {
      // Never break gameplay if browser blocks or lacks TTS voice
    }
  }

  /** Player sends out a Ritmon at battle start ("Firebud, I choose you!") */
  public speakChooseRitmon(monName: string, isSwitch = false): void {
    this.callCounter++;
    if (isSwitch) {
      this.speak(`Come back! ${monName}, I choose you!`, 'hero', true);
      return;
    }
    const lines = [
      `${monName}, I choose you!`,
      `Go, ${monName}! I choose you!`,
      `Let's go, ${monName}! I choose you!`,
    ];
    this.speak(lines[this.callCounter % lines.length], 'hero', true);
  }

  /** Player commands an attack or shield move ("Firebud, use Fire Blast!") */
  public speakAttackCommand(monName: string, moveName: string, category: 'physical' | 'special' | 'status'): void {
    this.callCounter++;
    if (category === 'status') {
      this.speak(`${monName}, activate ${moveName}!`, 'hero', true);
      return;
    }
    const lines = [
      `${monName}, use ${moveName}!`,
      `Now ${monName}! Unleash ${moveName}!`,
      `Go, ${monName}! Hit them with ${moveName}!`,
      `${monName}, attack with ${moveName}!`,
    ];
    this.speak(lines[this.callCounter % lines.length], 'hero', true);
  }

  /** Enemy Boss or Trainer calls out their move */
  public speakEnemyAttack(opponentName: string, monName: string, moveName: string, isWild: boolean): void {
    if (isWild) return; // Wild monsters don't have human trainers shouting commands
    const isBoss = /void|guardian|boss|ghost/i.test(opponentName);
    const role: VoiceRole = isBoss ? 'boss' : 'rival';
    const line = isBoss ? `Feel my ${moveName}!` : `${monName}, use ${moveName}!`;
    this.speak(line, role, true);
  }

  /** Battle Victory / Ritmon Recruited celebration */
  public speakVictory(capturedName?: string): void {
    if (capturedName) {
      this.speak(`Awesome! ${capturedName} joined our team!`, 'hero', true);
    } else {
      this.speak('Yes! We won the battle!', 'hero', true);
    }
  }

  /** NPC Mission / Story Dialogue in matching English character voice */
  public speakDialogue(speakerTitle: string, body: string): void {
    const role = inferVoiceRole(speakerTitle, body);
    // Keep very long reward summaries concise & natural to hear
    const spoken = body.length > 360 ? `${body.slice(0, 355)}...` : body;
    this.speak(spoken, role, true);
  }

  /** Quick voice preview sample for Settings */
  public playSample(): void {
    this.speak('Firebud, I choose you! Now Firebud, use Fire Blast!', 'hero', true);
  }
}

export const voicePack = new VoicePackEngine();
