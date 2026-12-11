import { useEffect, useState, useSyncExternalStore } from "react";

import { useSettings } from "@/hooks/useSettings";
import {
  effectiveDataMode,
  isWeakDevice,
  liteReason,
  medianLatency,
  networkQuality,
  SLOW_LATENCY_MS,
  type ConnectionInfo,
  type LiteReason,
  type NetworkQuality,
} from "@/lib/data-saver-rules";
import type { DataMode } from "@/lib/prefs";

type NetConnection = NonNullable<ConnectionInfo> & EventTarget;

// --- Latence mesurée sur les chargements réels de PANU (aucune requête supplémentaire) ---
const samples: number[] = [];
const latencyListeners = new Set<() => void>();
let measured: number | undefined;
let observing = false;

function bucket(ms: number | undefined): number {
  return ms === undefined ? 0 : ms >= SLOW_LATENCY_MS ? 3 : ms >= 300 ? 2 : 1;
}

function addSample(entry: PerformanceEntry) {
  const e = entry as PerformanceResourceTiming;
  if (!e.name.startsWith(window.location.origin)) return;
  // Les fichiers servis depuis le cache ne disent rien du réseau.
  if (!(e.requestStart > 0) || !(e.responseStart > e.requestStart) || e.transferSize === 0) return;
  samples.push(e.responseStart - e.requestStart);
  if (samples.length > 8) samples.shift();
  const next = medianLatency(samples);
  const changed = bucket(next) !== bucket(measured);
  measured = next;
  // Les écrans ne sont prévenus que si la connexion change de catégorie.
  if (changed) latencyListeners.forEach((l) => l());
}

function subscribeLatency(listener: () => void) {
  latencyListeners.add(listener);
  if (!observing && typeof PerformanceObserver !== "undefined") {
    observing = true;
    try {
      const observer = new PerformanceObserver((list) => list.getEntries().forEach(addSample));
      observer.observe({ type: "resource", buffered: true });
      observer.observe({ type: "navigation", buffered: true });
    } catch {
      /* Navigateur sans mesure des chargements : la qualité reste « non communiquée ». */
    }
  }
  return () => {
    latencyListeners.delete(listener);
  };
}

function readConnection(): ConnectionInfo {
  if (typeof navigator === "undefined") return undefined;
  const c = (navigator as unknown as { connection?: NetConnection }).connection;
  return c ? { type: c.type, effectiveType: c.effectiveType, saveData: c.saveData, rtt: c.rtt, downlink: c.downlink } : undefined;
}

/** Connexion signalée par le téléphone, mise à jour en continu (Wi-Fi ↔ 4G ↔ 3G, économiseur, latence). */
export function useConnection(): ConnectionInfo {
  const [conn, setConn] = useState<ConnectionInfo>(undefined);
  const latency = useSyncExternalStore(subscribeLatency, () => measured, () => undefined);
  useEffect(() => {
    setConn(readConnection());
    const c = (navigator as unknown as { connection?: NetConnection }).connection;
    if (!c?.addEventListener) return;
    const onChange = () => setConn(readConnection());
    c.addEventListener("change", onChange);
    return () => c.removeEventListener("change", onChange);
  }, []);
  if (latency === undefined) return conn;
  return { ...conn, measuredRtt: latency };
}

/** Appareil modeste (peu de mémoire ou de cœurs), connu seulement après l'affichage. */
export function useWeakDevice(): boolean {
  const [weak, setWeak] = useState(false);
  useEffect(() => {
    const nav = navigator as Navigator & { deviceMemory?: number };
    setWeak(isWeakDevice({ memory: nav.deviceMemory, cores: nav.hardwareConcurrency || undefined }));
  }, []);
  return weak;
}

/** Mode d'économie de données réellement appliqué (choix de l'utilisateur, durci si réseau lent ou appareil modeste). */
export function useDataMode(): {
  mode: DataMode;
  chosen: DataMode;
  connection: ConnectionInfo;
  heavyWifiOnly: boolean;
  /** Mode PANU Lite actif, et pourquoi. */
  lite: LiteReason | null;
} {
  const { prefs } = useSettings();
  const connection = useConnection();
  const weak = useWeakDevice();
  return {
    mode: effectiveDataMode(prefs.data_mode, prefs.data_saver, connection, weak),
    chosen: prefs.data_mode,
    connection,
    heavyWifiOnly: prefs.heavy_wifi_only,
    lite: liteReason(prefs.data_mode, prefs.data_saver, connection, weak),
  };
}

/** En ligne / hors ligne, pour afficher clairement l'état du réseau. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

export function useNetworkQuality(): { quality: NetworkQuality; connection: ConnectionInfo } {
  const connection = useConnection();
  const online = useOnline();
  return { quality: networkQuality(connection, online), connection };
}
