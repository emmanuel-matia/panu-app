import { Link } from "@tanstack/react-router";
import { Smartphone } from "lucide-react";

import { usePhoneSignInOpen } from "@/hooks/usePhoneSignIn";
import { cn } from "@/lib/utils";

/** Connexion par numéro de téléphone (code reçu par SMS), au même niveau que le bouton Google. */
export function PhoneButton({ className }: { className?: string }) {
  const open = usePhoneSignInOpen();
  if (!open) return null;
  return (
    <Link
      to="/connexion-telephone"
      className={cn(
        "flex h-auto min-h-12 w-full items-center justify-center gap-3 rounded-full border border-border bg-surface px-4 py-2 text-center text-sm font-semibold leading-tight text-surface-foreground transition-colors hover:bg-muted",
        className,
      )}
    >
      <Smartphone className="size-5 shrink-0" aria-hidden />
      Continuer avec mon numéro de téléphone
    </Link>
  );
}
