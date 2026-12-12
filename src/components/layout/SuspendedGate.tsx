import { ShieldAlert } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

/** Écran affiché à un membre dont le compte est suspendu. Le blocage réel est appliqué par la base. */
export function SuspendedGate() {
  const { profile } = useAuth();
  if (!profile?.suspended_at) return null;
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="suspendu-titre" className="fixed inset-0 z-[100] flex items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm space-y-4 text-center">
        <ShieldAlert aria-hidden className="mx-auto size-12 text-destructive" />
        <h1 id="suspendu-titre" className="font-display text-xl font-bold text-foreground">Compte suspendu</h1>
        <p className="text-sm text-muted-foreground">
          Votre compte PANU a été suspendu le {new Date(profile.suspended_at).toLocaleDateString("fr-FR", { dateStyle: "long" })}. Vous ne pouvez plus publier, commenter, envoyer de messages ni lancer de direct tant qu'il n'est pas réactivé.
        </p>
        {profile.suspended_reason ? <p className="rounded-2xl border border-border bg-surface p-3 text-sm text-foreground">Motif : {profile.suspended_reason}</p> : null}
        <button type="button" onClick={() => void supabase.auth.signOut()} className="inline-flex h-11 items-center justify-center rounded-full border border-border px-6 text-sm font-semibold text-foreground">
          Se déconnecter
        </button>
      </div>
    </div>
  );
}
