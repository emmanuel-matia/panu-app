/**
 * Règles d'adaptation du LIVE au réseau (module pur, testé dans live-network-rules.test.ts).
 * Trois paliers : image normale, image réduite, son seul. Le son n'est jamais coupé par ces règles.
 * Elles ne touchent pas au mode « économie de données », qui reste un choix manuel du membre.
 */
import type { DataMode } from './prefs';

export type LiveNetLevel = 'full' | 'reduced' | 'audio';
export type LiveNetQuality = 'excellent' | 'good' | 'poor' | 'lost' | 'unknown';
export type LiveNetSample = { quality: LiveNetQuality; lossPct?: number | undefined; availableKbps?: number | undefined; rttMs?: number | undefined };
export type LiveNetState = { level: LiveNetLevel; bad: number; good: number };
export type LiveLayer = 'low' | 'medium' | 'high';

export const LIVE_NET_SAMPLE_MS = 2000;
/** Après une connexion, l'estimation du débit part de bas : on n'en tire aucune conclusion pendant ce délai. */
export const LIVE_NET_GRACE_MS = 10_000;
export const LIVE_NET_START: LiveNetState = { level: 'full', bad: 0, good: 0 };
const STEP_UP = 5, STEP_UP_FROM_AUDIO = 8, TO_REDUCED = 2, TO_AUDIO = 3;

/** Couches vidéo publiées par l'hôte (largeur, hauteur, débit, images/s) sous l'image complète 720×1280. */
export const LIVE_LAYERS = { low: [270, 480, 150_000, 15], medium: [540, 960, 500_000, 24] } as const;
export const LIVE_TOP = { bitrate: 1_700_000, fps: 30 } as const;
/** Invité du panel : une image plus légère, car jusqu'à dix invités sont reçus en même temps. */
export const LIVE_GUEST_TOP = { bitrate: 400_000, fps: 20 } as const;
export const LIVE_AUDIO_BPS = { full: 48_000, weak: 24_000 } as const;

export function gradeNetSample(s: LiveNetSample, level: LiveNetLevel): 'ok' | 'weak' | 'dead' {
  // En son seul, plus aucune vidéo ne sonde le débit : l'estimation ne veut plus rien dire.
  const kbps = level === 'audio' ? undefined : s.availableKbps;
  const loss = s.lossPct ?? 0;
  if (s.quality === 'lost' || loss >= 25 || (kbps !== undefined && kbps < 90)) return 'dead';
  if (s.quality === 'poor' || loss >= 8 || (s.rttMs ?? 0) >= 900 || (kbps !== undefined && kbps < (level === 'full' ? 250 : 150))) return 'weak';
  return 'ok';
}

/** Palier suivant : on descend vite (4 à 6 s de mauvais réseau), on remonte lentement (10 à 16 s de bon réseau). */
export function nextNetState(s: LiveNetState, sample: LiveNetSample): LiveNetState {
  const g = gradeNetSample(sample, s.level);
  if (g === 'ok') {
    const good = s.good + 1;
    if (s.level === 'audio' && good >= STEP_UP_FROM_AUDIO) return { level: 'reduced', bad: 0, good: 0 };
    if (s.level === 'reduced' && good >= STEP_UP) return { level: 'full', bad: 0, good: 0 };
    return { level: s.level, bad: 0, good };
  }
  if (g === 'weak') {
    if (s.level === 'full') { const bad = s.bad + 1; return bad >= TO_REDUCED ? { level: 'reduced', bad: 0, good: 0 } : { level: 'full', bad, good: 0 }; }
    if (s.level === 'audio') { const good = s.good + 1; return good >= STEP_UP_FROM_AUDIO ? { level: 'reduced', bad: 0, good: 0 } : { level: 'audio', bad: 0, good }; }
    return { level: 'reduced', bad: 0, good: 0 };
  }
  if (s.level === 'audio') return { level: 'audio', bad: 0, good: 0 };
  const bad = s.bad + 1;
  if (bad >= TO_AUDIO) return { level: 'audio', bad: 0, good: 0 };
  if (s.level === 'full' && bad >= TO_REDUCED) return { level: 'reduced', bad, good: 0 };
  return { level: s.level, bad, good: 0 };
}

/** Ce que l'appareil envoie : le son toujours, l'image selon la qualité choisie et l'état du réseau. */
export function livePublishPlan(mode: DataMode, level: LiveNetLevel): { video: boolean; layer: LiveLayer; fps: number; audioBitrate: number } {
  if (level === 'audio') return { video: false, layer: 'low', fps: 15, audioBitrate: LIVE_AUDIO_BPS.weak };
  if (level === 'reduced') return { video: true, layer: 'low', fps: 15, audioBitrate: LIVE_AUDIO_BPS.weak };
  return mode === 'high' ? { video: true, layer: 'high', fps: 30, audioBitrate: LIVE_AUDIO_BPS.full } : { video: true, layer: 'medium', fps: 15, audioBitrate: LIVE_AUDIO_BPS.full };
}

/** Ce que l'appareil reçoit : l'économie de données choisie par le membre coupe l'image ; sinon le réseau décide. */
export function liveSubscribePlan(mode: DataMode, level: LiveNetLevel): { video: boolean; layer: LiveLayer } {
  if (mode === 'max' || level === 'audio') return { video: false, layer: 'low' };
  if (level === 'reduced') return { video: true, layer: 'low' };
  return { video: true, layer: mode === 'high' ? 'high' : 'medium' };
}

const DELAYS = [1000, 2000, 4000, 8000, 15_000];
export const LIVE_REJOIN_MAX = 14;
/** Attente avant une nouvelle tentative de reprise ; null = on arrête d'essayer seul (environ trois minutes). */
export function rejoinDelay(attempt: number): number | null {
  if (attempt >= LIVE_REJOIN_MAX) return null;
  return DELAYS[Math.min(Math.max(0, attempt), DELAYS.length - 1)] ?? 15_000;
}
/** Départ volontaire, exclusion, double connexion ou salle fermée : ne jamais revenir tout seul. */
export function shouldAutoRejoin(reason: number | null | undefined): boolean {
  return ![1, 2, 4, 5, 10].includes(reason ?? 0);
}

export function liveNetNotice(level: LiveNetLevel): string {
  return level === 'audio' ? 'Connexion très faible · son seul' : level === 'reduced' ? 'Connexion faible · image réduite' : '';
}
