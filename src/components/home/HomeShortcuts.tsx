import { Link } from "@tanstack/react-router";
import { ArrowRight, Briefcase, CircleHelp, GraduationCap, Grid2X2, Radio, ShoppingBag, Trophy, Tv, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSettings } from "@/hooks/useSettings";

const EXTRA = {
  messages: { to: "/messages", label: "Messages" },
  notifications: { to: "/notifications", label: "Notifications" },
  marketplace: { to: "/marketplace", label: "Marketplace" },
  formations: { to: "/formations", label: "Formations" },
} as const;
const tile = "flex h-auto min-w-0 flex-col items-center justify-center gap-2 rounded-lg border border-border bg-surface px-1 py-3 text-foreground hover:bg-muted";

export function HomeShortcuts({ trending }: { trending: boolean }) {
  void trending;
  const { prefs } = useSettings();
  return (
    <section aria-label="Accès rapides" className="border-y border-border bg-surface-gradient px-3 py-2.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Zap className="size-5 text-gold" /> Accès rapides</h2>
        <Link to="/decouvrir" className="flex items-center gap-1 text-xs font-bold text-electric">Tout voir <ArrowRight className="size-4" /></Link>
      </div>
      <div className="grid grid-cols-5 gap-2">
        <Button disabled className={tile} title="PANU TV n’est pas encore disponible"><Tv className="size-6 text-electric" /><span className="text-[0.625rem] sm:text-xs">PANU TV</span><span className="text-[0.5625rem] text-muted-foreground">Bientôt</span></Button>
        <Button asChild className={tile}><Link to="/decouvrir" search={{ categorie: "Sport" }}><Trophy className="size-6 text-gold" /><span className="text-[0.625rem] sm:text-xs">PANU Sport</span></Link></Button>
        <Button asChild className={tile}><Link to="/live"><Radio className="size-6 text-destructive" /><span className="text-[0.625rem] sm:text-xs">PANU Live</span></Link></Button>
        <Button disabled className={tile} title="Emploi n’est pas encore disponible"><Briefcase className="size-6 text-electric" /><span className="text-[0.625rem] sm:text-xs">Emploi</span><span className="text-[0.5625rem] text-muted-foreground">Bientôt</span></Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button className={tile}><Grid2X2 className="size-6 text-accent" /><span className="text-[0.625rem] sm:text-xs">Plus</span></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60 max-w-[calc(100vw-2rem)]">
            <DropdownMenuLabel>Les espaces PANU</DropdownMenuLabel>
            <DropdownMenuItem asChild><Link to="/marketplace"><ShoppingBag /> Marketplace</Link></DropdownMenuItem>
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
