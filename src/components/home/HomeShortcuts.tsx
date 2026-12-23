import { Link } from "@tanstack/react-router";
import { Bot, Briefcase, CircleHelp, Clapperboard, GraduationCap, Grid2X2, Radio, ShoppingBag, Sparkles, Trophy, Tv } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSettings } from "@/hooks/useSettings";

const EXTRA = {
  messages: { to: "/messages", label: "Messages" },
  notifications: { to: "/notifications", label: "Notifications" },
  marketplace: { to: "/marketplace", label: "PANU Market" },
  formations: { to: "/formations", label: "Formations" },
} as const;
const tile = "flex h-auto min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border border-border bg-surface px-0.5 py-1.5 text-foreground hover:bg-muted";
const label = "max-w-full truncate text-[0.5625rem] leading-tight sm:text-xs";

export function HomeShortcuts({ trending }: { trending: boolean }) {
  void trending;
  const { prefs } = useSettings();
  return (
    <section aria-label="Accès rapides" className="border-y border-border bg-surface-gradient px-2 py-1.5">
      <h2 className="sr-only">Accès rapides</h2>
      <div className="grid grid-cols-6 gap-1">
        <Button asChild className={tile}><Link to="/creer/video" search={{ mode: "ai" }}><Sparkles className="size-5 text-gold" /><span className={label}>Studio IA</span></Link></Button>
        <Button asChild className={tile}><Link to="/sport"><Trophy className="size-5 text-gold" /><span className={label}>Sport</span></Link></Button>
        <Button asChild className={tile}><Link to="/live"><Radio className="size-5 text-destructive" /><span className={label}>Live</span></Link></Button>
        <Button disabled className={tile} title="PANU TV n’est pas encore disponible"><Tv className="size-5 text-electric" /><span className={label}>TV · bientôt</span></Button>
        <Button disabled className={tile} title="Emploi n’est pas encore disponible"><Briefcase className="size-5 text-electric" /><span className={label}>Emploi · bientôt</span></Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button className={tile}><Grid2X2 className="size-5 text-accent" /><span className={label}>Plus</span></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60 max-w-[calc(100vw-2rem)]">
            <DropdownMenuLabel>Les espaces PANU</DropdownMenuLabel>
            <DropdownMenuItem asChild><Link to="/assistant"><Bot /> Assistant IA</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/creer/montage"><Clapperboard /> Studio de montage</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/marketplace"><ShoppingBag /> PANU Market</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/formations"><GraduationCap /> Formations</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/decouvrir" search={{ categorie: "Afrique" }}>Afrique</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/decouvrir" search={{ categorie: "Business" }}>Business</Link></DropdownMenuItem>
            {prefs.tab_extras.filter(id => id === "messages" || id === "notifications").map(id => <DropdownMenuItem key={id} asChild><Link to={EXTRA[id].to}>{EXTRA[id].label}</Link></DropdownMenuItem>)}
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled><CircleHelp /> PANU TV · Emploi : bientôt</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </section>
  );
}
