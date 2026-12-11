import { WifiOff } from "lucide-react";
import { useEffect, useState } from "react";

import { useAuth } from "@/hooks/useAuth";
import { useOnline } from "@/hooks/useDataMode";
import { QUEUE_EVENT, queueSummary, readQueue } from "@/lib/offline-queue";

/** Bandeau affiché dès que le téléphone perd Internet, avec le nombre d'actions gardées en attente. */
export function NetworkBanner() {
  const online = useOnline();
  const { user } = useAuth();
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    if (!user) return setWaiting(0);
    const read = () => setWaiting(readQueue(user.id).length);
    read();
    window.addEventListener(QUEUE_EVENT, read);
    return () => window.removeEventListener(QUEUE_EVENT, read);
  }, [user]);
  if (online) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[60] flex items-center justify-center gap-2 bg-destructive px-3 py-1.5 text-center text-xs font-semibold text-destructive-foreground"
    >
      <WifiOff className="size-3.5 shrink-0" />
      <span>
        Hors ligne{waiting ? ` · ${queueSummary(waiting)}` : ""} : vos J'aime, enregistrements et commentaires partiront au
        retour d'Internet. Publier, les messages et le Studio IA demandent une connexion.
      </span>
    </div>
  );
}
