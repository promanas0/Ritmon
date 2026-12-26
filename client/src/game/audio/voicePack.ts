/**
 * RITMON — Studio-Quality English Human Neural Voice Pack
 * Uses real Microsoft Neural Human Voices via /api/tts (cached MP3s) so:
 *   - Hero (Dlicom) sounds like a natural, energetic 18-year-old boy (BrianNeural)
 *   - King Aldric, War Lord, Void Boss, Queen Elena, Princess Lily, Professor each have real human voice actors
 *   - Pre-summon timing awaits "Firebud, I choose you!" BEFORE the Ritmon pops out!
 * Automatically falls back to the highest-quality browser Natural English voice if the server is offline.
 */

import { apiUrl } from '../../config/api';

export type VoiceRole = 'hero' | 'king' | 'warlord' | 'boss' | 'female' | 'child' | 'elder' | 'rival';

const STORAGE_KEY = 'ritmon_voice_pack_v1';
const MAX_BLOB_CACHE = 160;

interface RoleFallbackTuning {
  pitch: number;
  rate: number;
  volume: number;
  preferFemale?: boolean;
  preferUkMale?: boolean;
  preferMale?: boolean;
}

const FALLBACK_PROFILES: Record<VoiceRole, RoleFallbackTuning> = {
  hero: { pitch: 1.06, rate: 1.05, volume: 0.95, preferMale: true },
  king: { pitch: 0.82, rate: 0.92, volume: 0.96, preferUkMale: true },
  warlord: { pitch: 0.72, rate: 0.96, volume: 0.98, preferMale: true },
  boss: { pitch: 0.48, rate: 0.86, volume: 1.0, preferMale: true },
  female: { pitch: 1.12, rate: 1.0, volume: 0.94, preferFemale: true },
  child: { pitch: 1.28, rate: 1.04, volume: 0.94, preferFemale: true },
  elder: { pitch: 0.88, rate: 0.94, volume: 0.94, preferUkMale: true },
  rival: { pitch: 1.02, rate: 1.08, volume: 0.94, preferMale: true },
};

function sanitizeForSpeech(raw: string): string {
  return raw
    .replace(/^[A-Za-z0-9'’.\s&-]{2,36}:\s*/g, '')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ')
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
  if (
    /professor|elmwood|farmer|thomas|gravekeeper|silas|woodcutter|garin|fisherman|corin|master|vance|steward|librarian|torch|elder/.test(
      s
    )
  ) {
    return 'elder';
  }
  if (/rival|kai|duelist|trainer|scout/.test(s)) return 'rival';
  return 'elder';
}

class VoicePackEngine {
  private enabled = true;
  private voices: SpeechSynthesisVoice[] = [];
  private listeners = new Set<() => void>();
  private blobCache = new Map<string, string>();
  private inflightFetch = new Map<string, Promise<string | null>>();
  private activeAudio: HTMLAudioElement | null = null;
  private activeToken = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved === 'off') this.enabled = false;
      } catch {
        // ignore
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

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    try {
      localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off');
    } catch {
      // ignore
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
    this.activeToken++;
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.currentTime = 0;
        this.activeAudio.onended = null;
        this.activeAudio.onerror = null;
      } catch {
        // ignore
      }
      this.activeAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  private async fetchNeuralBlobUrl(role: VoiceRole, cleanText: string): Promise<string | null> {
    const key = `${role}::${cleanText}`;
    const hit = this.blobCache.get(key);
    if (hit) return hit;

    const pending = this.inflightFetch.get(key);
    if (pending) return pending;

    const p = (async () => {
      try {
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), 3500);
        const url = apiUrl(`/api/tts?role=${encodeURIComponent(role)}&text=${encodeURIComponent(cleanText)}`);
        const res = await fetch(url, { signal: ctrl.signal });
        window.clearTimeout(timer);
        if (!res.ok) return null;
        const blob = await res.blob();
        if (blob.size < 128) return null;
        const objUrl = URL.createObjectURL(blob);
        if (this.blobCache.size >= MAX_BLOB_CACHE) {
          const oldestKey = this.blobCache.keys().next().value;
          if (oldestKey) {
            const oldUrl = this.blobCache.get(oldestKey);
            if (oldUrl) URL.revokeObjectURL(oldUrl);
            this.blobCache.delete(oldestKey);
          }
        }
        this.blobCache.set(key, objUrl);
        return objUrl;
      } catch {
        return null;
      } finally {
        this.inflightFetch.delete(key);
      }
    })();

    this.inflightFetch.set(key, p);
    return p;
  }

  /** Silently pre-caches an upcoming battle line so playback is 0ms instant! */
  public prewarm(text: string, role: VoiceRole = 'hero'): void {
    if (!this.enabled) return;
    const clean = sanitizeForSpeech(text);
    if (!clean) return;
    void this.fetchNeuralBlobUrl(role, clean);
  }

  private pickBestNaturalFallbackVoice(role: VoiceRole): SpeechSynthesisVoice | null {
    if (this.voices.length === 0) this.refreshVoices();
    const en = this.voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
    if (en.length === 0) return null;

    // Strongly prioritize neural/natural cloud voices over robotic SAPI5 desktop voices!
    const natural = en.filter((v) => /natural|online|google|neural|samantha|daniel|alex/i.test(v.name));
    const pool = natural.length > 0 ? natural : en;
    const tuning = FALLBACK_PROFILES[role];
    const find = (re: RegExp) => pool.find((v) => re.test(`${v.name} ${v.lang}`));

    if (tuning.preferFemale) {
      return find(/ava|aria|jenny|sonia|google us english|samantha|female/i) ?? pool[0];
    }
    if (tuning.preferUkMale) {
      return find(/ryan|google uk english male|daniel|george|en-GB/i) ?? pool[0];
    }
    if (tuning.preferMale) {
      return find(/brian|andrew|guy|steffan|christopher|google uk english male|google us english|alex/i) ?? pool[0];
    }
    return pool[0];
  }

  private speakBrowserFallback(clean: string, role: VoiceRole, token: number, maxWaitMs: number): Promise<void> {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || token !== this.activeToken) {
        resolve();
        return;
      }
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(guard);
        resolve();
      };
      const guard = window.setTimeout(done, maxWaitMs);
      try {
        const synth = window.speechSynthesis;
        synth.cancel();
        const utter = new SpeechSynthesisUtterance(clean);
        const tuning = FALLBACK_PROFILES[role];
        const chosen = this.pickBestNaturalFallbackVoice(role);
        if (chosen) utter.voice = chosen;
        utter.lang = chosen?.lang || 'en-US';
        utter.pitch = tuning.pitch;
        utter.rate = tuning.rate;
        utter.volume = tuning.volume;
        utter.onend = done;
        utter.onerror = done;
        synth.speak(utter);
      } catch {
        done();
      }
    });
  }

  /**
   * Speaks a line using real Microsoft Neural Human Voices (falling back cleanly to Natural browser TTS).
   * Returns a Promise that resolves when the line finishes speaking (capped by maxWaitMs).
   */
  public async speak(text: string, role: VoiceRole = 'hero', maxWaitMs = 4500): Promise<void> {
    if (!this.enabled) return;
    const clean = sanitizeForSpeech(text);
    if (!clean) return;

    this.stop();
    const myToken = this.activeToken;

    const blobUrl = await this.fetchNeuralBlobUrl(role, clean);
    if (myToken !== this.activeToken) return;

    if (blobUrl) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(guard);
          if (this.activeAudio === audio) this.activeAudio = null;
          resolve();
        };
        const guard = window.setTimeout(done, maxWaitMs);
        const audio = new Audio(blobUrl);
        audio.volume = 0.96;
        this.activeAudio = audio;
        audio.onended = done;
        audio.onerror = () => {
          done();
        };
        audio.play().catch(() => {
          // If autoplay blocked on first gesture, fallback cleanly
          done();
        });
      });
      return;
    }

    await this.speakBrowserFallback(clean, role, myToken, maxWaitMs);
  }

  /**
   * Energetic 18-year-old Hero calls out the Ritmon BEFORE it pops out onto the battlefield!
   * Resolves right when the voice finishes so the Rit Orb throws right after the call!
   */
  public async speakChooseRitmon(monName: string, isSwitch = false): Promise<void> {
    if (!this.enabled) return;
    const line = isSwitch ? `Come back! ${monName}, I choose you!` : `Go, ${monName}! I choose you!`;
    await this.speak(line, 'hero', 2100);
  }

  /** Hero shouts the move command in energetic 18-year-old human voice! */
  public speakAttackCommand(monName: string, moveName: string, category: 'physical' | 'special' | 'status'): void {
    if (!this.enabled) return;
    const line = category === 'status' ? `${monName}, use ${moveName}!` : `${monName}, use ${moveName}!`;
    void this.speak(line, 'hero', 2400);
  }

  /** Pre-warms battle start call + all 4 equipped moves in the background for 0ms attack voice! */
  public prewarmBattleLines(monName: string, moveNames: string[]): void {
    if (!this.enabled) return;
    this.prewarm(`Go, ${monName}! I choose you!`, 'hero');
    for (const mv of moveNames.slice(0, 4)) {
      this.prewarm(`${monName}, use ${mv}!`, 'hero');
    }
  }

  /** Enemy Boss or Trainer calls out their move */
  public speakEnemyAttack(opponentName: string, monName: string, moveName: string, isWild: boolean): void {
    if (!this.enabled || isWild) return;
    const isBoss = /void|guardian|boss|ghost/i.test(opponentName);
    const role: VoiceRole = isBoss ? 'boss' : 'rival';
    const line = isBoss ? `Feel my ${moveName}!` : `${monName}, use ${moveName}!`;
    void this.speak(line, role, 2400);
  }

  /** Battle Victory / Ritmon Recruited celebration */
  public speakVictory(capturedName?: string): void {
    if (!this.enabled) return;
    if (capturedName) {
      void this.speak(`Awesome! ${capturedName} joined our team!`, 'hero', 2800);
    } else {
      void this.speak('Yes! We won the battle!', 'hero', 2400);
    }
  }

  /** NPC Mission / Story Dialogue in matching natural human voice actor */
  public speakDialogue(speakerTitle: string, body: string): void {
    if (!this.enabled) return;
    const role = inferVoiceRole(speakerTitle, body);
    const spoken = body.length > 360 ? `${body.slice(0, 355)}...` : body;
    void this.speak(spoken, role, 18000);
  }

  /** Quick 18-year-old human hero voice preview sample for Settings */
  public playSample(): void {
    void this.speak('Go, Firebud! I choose you! Now Firebud, use Fire Blast!', 'hero', 4500);
  }
}

export const voicePack = new VoicePackEngine();
