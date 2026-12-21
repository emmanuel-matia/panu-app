import { Link } from "@tanstack/react-router";
import { ChevronDown, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Bouton Communication de l'accueil : même apparence, ouvre directement l'espace Communication. */
export function CommunicationMenu() {
  return (
    <Button asChild aria-label="Communication" className="h-10 shrink-0 gap-1 rounded-full bg-communication px-3 max-[400px]:px-2 text-communication-foreground hover:bg-communication/90">
      <Link to="/communication">
        <Phone className="size-5" /><ChevronDown className="size-3" />
      </Link>
    </Button>
  );
}
