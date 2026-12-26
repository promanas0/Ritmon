import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

export type ServerVoiceRole = 'hero' | 'king' | 'warlord' | 'boss' | 'female' | 'child' | 'elder' | 'rival';

interface NeuralVoiceConfig {
  voice: string;
  pitch: string;
  rate: string;
}

/**
 * Studio-quality Microsoft Edge Neural Human Voice cast for RITMON.
 * - hero: Energetic 18-year-old male trainer (BrianNeural, youthful pitch & upbeat anime energy!)
 * - king: Noble British Royal King (RyanNeural)
 * - warlord: Deep battle-hardened Army Commander (ChristopherNeural)
 * - boss: Menacing deep Void Dragon / Elemental Guardians (EricNeural)
 * - female: Warm natural Queen / Nurse / Guide (AvaNeural)
 * - child: Genuine child voice for Princess / Anya / Meera / Toby (AnaNeural)
 * - elder: Wise mentor / Professor / Farmer / Fisherman (ThomasNeural)
 * - rival: Confident rival teen trainer (AndrewNeural)
 */
const NEURAL_CAST: Record<ServerVoiceRole, NeuralVoiceConfig> = {
  hero: { voice: 'en-US-BrianNeural', pitch: '+6Hz', rate: '+8%' },
  king: { voice: 'en-GB-RyanNeural', pitch: '-8Hz', rate: '-5%' },
  warlord: { voice: 'en-US-ChristopherNeural', pitch: '-14Hz', rate: '-2%' },
  boss: { voice: 'en-US-EricNeural', pitch: '-24Hz', rate: '-12%' },
  female: { voice: 'en-US-AvaNeural', pitch: '+2Hz', rate: '+2%' },
  child: { voice: 'en-US-AnaNeural', pitch: '+4Hz', rate: '+4%' },
  elder: { voice: 'en-GB-ThomasNeural', pitch: '-4Hz', rate: '-4%' },
  rival: { voice: 'en-US-AndrewNeural', pitch: '+4Hz', rate: '+10%' },
};

const MAX_CACHE_ENTRIES = 400;
const audioCache = new Map<string, Buffer>();
const inflight = new Map<string, Promise<Buffer>>();

export function parseVoiceRole(raw: unknown): ServerVoiceRole {
  const s = String(raw ?? 'hero').toLowerCase() as ServerVoiceRole;
  return s in NEURAL_CAST ? s : 'hero';
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function synthesizeNeuralVoice(role: ServerVoiceRole, rawText: string): Promise<Buffer> {
  const cleanText = rawText.replace(/\s+/g, ' ').trim().slice(0, 380);
  if (!cleanText) {
    throw new Error('Empty TTS text');
  }

  const cacheKey = `${role}::${cleanText}`;
  const cached = audioCache.get(cacheKey);
  if (cached) {
    // Refresh LRU order
    audioCache.delete(cacheKey);
    audioCache.set(cacheKey, cached);
    return cached;
  }

  const existing = inflight.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    const cfg = NEURAL_CAST[role];
    const tts = new MsEdgeTTS();
    try {
      await tts.setMetadata(cfg.voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const { audioStream } = tts.toStream(escapeXml(cleanText), {
        pitch: cfg.pitch,
        rate: cfg.rate,
      });
      const chunks: Buffer[] = [];
      for await (const chunk of audioStream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const buf = Buffer.concat(chunks);
      if (buf.length < 128) {
        throw new Error('Empty audio stream returned');
      }
      if (audioCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = audioCache.keys().next().value;
        if (oldestKey) audioCache.delete(oldestKey);
      }
      audioCache.set(cacheKey, buf);
      return buf;
    } finally {
      try {
        tts.close();
      } catch {
        // ignore close errors
      }
      inflight.delete(cacheKey);
    }
  })();

  inflight.set(cacheKey, task);
  return task;
}
