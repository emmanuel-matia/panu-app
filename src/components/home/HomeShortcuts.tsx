import { Link } from "@tanstack/react-router";
import { Bot, Briefcase, Clapperboard, GraduationCap, Grid2X2, Radio, ShoppingBag, Sparkles, Plus, ChevronDown, Trophy, Tv } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent } from "@/components/ui/dropdown-menu";
import { useSettings } from "@/hooks/useSettings";

const EXTRA = {
  messages: { to: "/messages", label: "Messages" },
  notifications: { to: "/notifications", label: "Notifications" },
  marketplace: { to: "/marketplace", label: "PANU Market" },
  formations: { to: "/formations", label: "Formations" },
} as const;
/** Les anciens raccourcis restent accessibles dans un seul menu, sans changer leurs destinations. */
export function HomeAccessMenu() {
  const { prefs } = useSettings();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button aria-label="+ Accès" className="h-9 shrink-0 gap-1 rounded-full bg-brand px-1.5 text-[0.6875rem] font-bold text-primary-foreground shadow-glow max-[359px]:h-8 max-[359px]:px-1.5 max-[359px]:text-[0.625rem]">
          <Plus className="size-3.5" /><span>Accès</span><ChevronDown className="size-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60 max-w-[calc(100vw-2rem)] rounded-2xl p-2">
        <DropdownMenuLabel>Accès PANU</DropdownMenuLabel>
        <DropdownMenuItem asChild><Link to="/creer/video" search={{ mode: "ai" }}><Sparkles />Studio IA</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to="/sport"><Trophy />Sport</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to="/live"><Radio />Live</Link></DropdownMenuItem>
        <DropdownMenuItem disabled><Tv />TV · bientôt</DropdownMenuItem>
        <DropdownMenuItem disabled><Briefcase />Emploi · bientôt</DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger><Grid2X2 />Plus</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-w-[calc(100vw-2rem)] rounded-xl">
            <DropdownMenuLabel>Les espaces PANU</DropdownMenuLabel>
            <DropdownMenuItem asChild><Link to="/assistant"><Bot /> Assistant IA</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/creer/montage"><Clapperboard /> Studio de montage</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/marketplace"><ShoppingBag /> PANU Market</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/formations"><GraduationCap /> Formations</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/decouvrir" search={{ categorie: "Afrique" }}>Afrique</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/decouvrir" search={{ categorie: "Business" }}>Business</Link></DropdownMenuItem>
            {prefs.tab_extras.filter(id => id === "messages" || id === "notifications").map(id => <DropdownMenuItem key={id} asChild><Link to={EXTRA[id].to}>{EXTRA[id].label}</Link></DropdownMenuItem>)}

          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
