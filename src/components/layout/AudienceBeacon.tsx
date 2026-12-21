import { useServerFn } from "@tanstack/react-start";
import { useEffect } from "react";

import { useAuth } from "@/hooks/useAuth";
import { recordVisit } from "@/lib/audience.functions";

const EVERY_MS = 5 * 60_000;

/** Signale la visite au serveur à l'ouverture, au retour sur l'onglet et toutes les cinq minutes. N'affiche rien. */
export function AudienceBeacon() {
  const { user, loading } = useAuth();
  const record = useServerFn(recordVisit);
  const userId = user?.id ?? null;
  useEffect(() => {
    if (loading) return;
    let last = 0;
    const ping = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < EVERY_MS) return;
      last = Date.now();
      record().catch(() => { /* la mesure ne doit jamais gêner la navigation */ });
    };
    ping();
    const timer = window.setInterval(ping, 60_000);
    document.addEventListener("visibilitychange", ping);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", ping);
    };
  }, [userId, loading, record]);
  return null;
}
