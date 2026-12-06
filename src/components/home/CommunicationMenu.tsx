import { Link } from "@tanstack/react-router";
import { ChevronDown, Contact, MessageCircle, Mic, Phone, Video } from "lucide-react";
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
        <DropdownMenuItem asChild><Link to="/communication" search={{ mode: "video" }}><Video /> Appel vidéo</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to="/communication" search={{ mode: "audio" }}><Phone /> Appel audio</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to="/communication" search={{ mode: "voice" }}><Mic /> Message vocal</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to="/communication" search={{ mode: "contacts" }}><Contact /> Contacts</Link></DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link to="/messages"><MessageCircle /> Messages écrits</Link></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}