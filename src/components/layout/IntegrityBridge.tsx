import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";

import { useAuth } from "@/hooks/useAuth";
import { getPlayIntegrityService } from "@/lib/play-integrity.browser";
import { startIntegrityCheck, submitIntegrityToken } from "@/lib/play-integrity.functions";

/**
 * Contrôle d'intégrité silencieux dans l'application Android, une fois par session et par compte.
 * Un échec (ancienne version, pas de réseau, Google indisponible) ne change rien pour le membre.
 */
export function IntegrityBridge() {
  const { user } = useAuth();
  const start = useServerFn(startIntegrityCheck);
  const submit = useServerFn(submitIntegrityToken);
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    const service = getPlayIntegrityService();
    if (!service) return;
    const key = `panu.integrity.${userId}`;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, "1"); } catch { return; }
    void (async () => {
      try {
        const challenge = await start();
        if (!challenge.needed) return;
        const { token } = await service.request({ cloudProjectNumber: challenge.cloudProjectNumber, requestHash: challenge.requestHash });
        if (token) await submit({ data: { requestHash: challenge.requestHash, token } });
      } catch { /* contrôle facultatif : aucune conséquence pour le membre */ }
    })();
  }, [userId, start, submit]);
  return null;
}
