/**
 * Règles d'économie de données (module pur, testé dans data-saver-rules.test.ts).
 * Le mode choisi par l'utilisateur est durci automatiquement quand le téléphone signale
 * une connexion lente ou l'économiseur de données Android.
 */
import type { DataMode } from "./prefs";

export type ConnectionInfo =
  | {
      type?: string | undefined;
      effectiveType?: string | undefined;
      saveData?: boolean | undefined;
      /** Latence annoncée par le navigateur (ms). */
      rtt?: number | undefined;
      /** Débit descendant annoncé par le navigateur (Mbit/s). */
      downlink?: number | undefined;
      /** Latence mesurée par PANU sur ses propres chargements, pour les navigateurs qui n'annoncent rien. */
      measuredRtt?: number | undefined;
    }
  | undefined;

const SLOW = new Set(["slow-2g", "2g", "3g"]);
/** Au-delà de ce temps de réponse mesuré, la connexion est traitée comme une 2G/3G. */
export const SLOW_LATENCY_MS = 1400;
const FAST_LATENCY_MS = 300;
const FAST_DOWNLINK_MBPS = 5;

export function isSlowConnection(c: ConnectionInfo): boolean {
  if (!c) return false;
  if (c.saveData) return true;
  // Quand le navigateur annonce un type de réseau, il fait foi ; sinon on se fie à la latence mesurée.
  if (c.effectiveType) return SLOW.has(c.effectiveType);
  return (c.measuredRtt ?? 0) >= SLOW_LATENCY_MS;
}

/** Haut débit confirmé : Wi-Fi ou câble, débit annoncé élevé, aucun économiseur de données. */
export function isFastUnmetered(c: ConnectionInfo): boolean {
  return Boolean(c && !c.saveData && isWifi(c) && !isSlowConnection(c) && (c.downlink ?? 0) >= FAST_DOWNLINK_MBPS);
}

export type NetworkQuality = "offline" | "slow" | "medium" | "fast" | "unknown";

/** Qualité du réseau telle que PANU peut la connaître (un navigateur ne distingue pas la 5G de la 4G). */
export function networkQuality(c: ConnectionInfo, online: boolean): NetworkQuality {
  if (!online) return "offline";
  if (isSlowConnection(c)) return "slow";
  if (!c) return "unknown";
  if (c.effectiveType) return c.effectiveType === "4g" && (c.downlink ?? 0) >= FAST_DOWNLINK_MBPS ? "fast" : "medium";
  if (c.measuredRtt === undefined) return "unknown";
  return c.measuredRtt < FAST_LATENCY_MS ? "fast" : "medium";
}

export function networkLabel(q: NetworkQuality, c: ConnectionInfo): string {
  if (q === "offline") return "Hors ligne";
  const via = isWifi(c) ? "Wi-Fi" : c?.type === "cellular" ? "données mobiles" : null;
  const base =
    q === "slow"
      ? c?.saveData && !(c.effectiveType && SLOW.has(c.effectiveType))
        ? "Économiseur de données du téléphone activé"
        : "Connexion lente (2G/3G)"
      : q === "fast"
        ? "Haut débit (4G, 5G ou Wi-Fi rapide)"
        : q === "medium"
          ? "Connexion correcte"
          : "Qualité non communiquée par ce navigateur";
  return via && q !== "unknown" ? `${base} · ${via}` : base;
}

/** Latence médiane ; il faut au moins trois mesures pour conclure. */
export function medianLatency(samples: number[]): number | undefined {
  const ok = samples.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (ok.length < 3) return undefined;
  return ok[Math.floor(ok.length / 2)];
}

export type DeviceInfo = { memory?: number | undefined; cores?: number | undefined };

/** Appareil modeste : 1 Go de mémoire ou moins, ou deux cœurs ou moins. */
export function isWeakDevice(d: DeviceInfo): boolean {
  return (d.memory !== undefined && d.memory <= 1) || (d.cores !== undefined && d.cores <= 2);
}

export type LiteReason = "choice" | "saver" | "slow" | "device";

/** Pourquoi le Mode PANU Lite est actif (null = inactif). Le choix de l'utilisateur est cité en premier. */
export function liteReason(mode: DataMode, legacySaver: boolean, c: ConnectionInfo, weakDevice: boolean): LiteReason | null {
  if (mode === "max" || legacySaver) return "choice";
  if (c?.saveData) return "saver";
  if (isSlowConnection(c)) return "slow";
  if (weakDevice) return "device";
  return null;
}

export function liteReasonText(r: LiteReason): string {
  if (r === "choice") return "vous avez choisi l'économie maximale";
  if (r === "saver") return "l'économiseur de données du téléphone est activé";
  if (r === "slow") return "la connexion est lente";
  return "ce téléphone a peu de mémoire";
}

export function isWifi(c: ConnectionInfo): boolean {
  return c?.type === "wifi" || c?.type === "ethernet";
}

/**
 * Mode réellement appliqué : une connexion lente, l'économiseur Android ou un appareil modeste imposent
 * l'économie maximale (Mode PANU Lite) ; en Wi-Fi rapide, le réglage « équilibré » passe en qualité élevée.
 * Le choix « économie maximale » de l'utilisateur n'est jamais relevé.
 */
export function effectiveDataMode(mode: DataMode, legacySaver: boolean, c: ConnectionInfo, weakDevice = false): DataMode {
  if (legacySaver || isSlowConnection(c) || weakDevice) return "max";
  if (mode === "balanced" && isFastUnmetered(c)) return "high";
  return mode;
}

/** Lecture automatique : jamais en économie maximale, ni hors Wi-Fi si l'utilisateur l'a demandé. */
export function autoplayAllowed(mode: DataMode, heavyWifiOnly: boolean, c: ConnectionInfo): boolean {
  if (mode === "max") return false;
  if (heavyWifiOnly && !isWifi(c)) return false;
  return true;
}

/**
 * Préchargement d'une vidéo : seule la vidéo à l'écran charge ses métadonnées ;
 * en économie maximale, rien n'est chargé avant que l'utilisateur appuie sur Lire.
 */
export function videoPreload(mode: DataMode, isActive: boolean): "none" | "metadata" | "auto" {
  if (mode === "max") return "none";
  if (!isActive) return "none";
  return mode === "high" ? "auto" : "metadata";
}

/** Taille maximale (plus grand côté, px) et qualité des photos envoyées. */
export function uploadImageTarget(mode: DataMode): { maxSide: number; quality: number } {
  if (mode === "max") return { maxSide: 1080, quality: 0.7 };
  if (mode === "balanced") return { maxSide: 1440, quality: 0.8 };
  return { maxSide: 2048, quality: 0.88 };
}

/** Un envoi lourd (vidéo) est retenu hors Wi-Fi si l'utilisateur l'a demandé. */
export function heavyUploadBlocked(heavyWifiOnly: boolean, c: ConnectionInfo): boolean {
  return heavyWifiOnly && !isWifi(c);
}

/** Nombre de publications chargées par page du fil. */
export const FEED_PAGE_SIZE = 10;
