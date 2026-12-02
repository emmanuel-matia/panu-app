import { Link } from "@tanstack/react-router";
import { ChevronDown, MessageCircle, Mic, Phone, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export function CommunicationMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button aria-label="Communication" className="h-10 shrink-0 gap-1 rounded-full bg-communication px-3 text-communication-foreground hover:bg-communication/90">
          <Phone className="size-5" /><ChevronDown className="size-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={10} className="w-64 max-w-[calc(100vw-2rem)] p-2">
        <DropdownMenuLabel>Communication</DropdownMenuLabel>
        <DropdownMenuItem disabled><Video /> Appel vidéo <span className="ml-auto text-[0.625rem]">Bientôt</span></DropdownMenuItem>
        <DropdownMenuItem disabled><Phone /> Appel audio <span className="ml-auto text-[0.625rem]">Bientôt</span></DropdownMenuItem>
        <DropdownMenuItem disabled><Mic /> Message vocal <span className="ml-auto text-[0.625rem]">Bientôt</span></DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link to="/messages"><MessageCircle /> Messages écrits</Link></DropdownMenuItem>
        <p className="px-2 pt-2 text-xs text-muted-foreground">Les appels et l’envoi de messages ne sont pas encore disponibles.</p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}