import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { Smartphone } from "lucide-react";
import { useEffect, useState } from "react";

import { useAuth } from "@/hooks/useAuth";
import { useLegalConsent } from "@/hooks/useLegalConsent";
import { supabase } from "@/integrations/supabase/client";

const key = (uid: string) => `panu.phone-prompt.${uid}`;

/**
 * Proposition facultative, sur l'accueil, d'ajouter un numéro au compte (inscription Google ou e-mail).
 * Jamais bloquante : « Plus tard » la referme sur cet appareil, et le numéro reste ajoutable dans « Retrouver mes amis ».
 */
export function PhonePrompt() {
  const { user } = useAuth();
  const { mustAccept } = useLegalConsent();
  const pathname = useLocation({ select: (l) => l.pathname });
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (user) setDismissed(window.localStorage.getItem(key(user.id)) === "1");
  }, [user]);

  const eligible = Boolean(user) && !user?.phone && pathname === "/" && !mustAccept && !dismissed;
  const myPhone = useQuery({
    queryKey: ["my-phone", user?.id],
    enabled: eligible,
    queryFn: async () => {
      const { data, error } = await supabase.from("phone_lookup").select("phone, discoverable").eq("user_id", user!.id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  if (!eligible || !user || !myPhone.isSuccess || myPhone.data) return null;

  function later() {
    window.localStorage.setItem(key(user!.id), "1");
    setDismissed(true);
  }

  return (
    <div role="region" aria-label="Ajouter un numéro de téléphone" className="fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 px-3">
      <div className="mx-auto max-w-md space-y-3 rounded-2xl border border-border bg-popover p-4 text-sm shadow-glow">
        <p className="flex items-start gap-2 text-surface-foreground">
          <Smartphone className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
          <span>
            <span className="font-semibold text-foreground">Ajoutez votre numéro de téléphone.</span> Vos contacts pourront vous retrouver sur PANU pour les
            messages et les appels. Facultatif et privé.
          </span>
        </p>
        <div className="flex gap-2">
          <Link to="/amis" onClick={later} className="flex h-10 flex-1 items-center justify-center rounded-full bg-brand text-sm font-semibold text-primary-foreground">
            Ajouter mon numéro
          </Link>
          <button type="button" onClick={later} className="h-10 flex-1 rounded-full border border-border text-sm font-semibold text-muted-foreground">
            Plus tard
          </button>
        </div>
      </div>
    </div>
  );
}
