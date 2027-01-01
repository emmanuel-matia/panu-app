import { Link } from "@tanstack/react-router";
import { Clapperboard, Compass, Home, Plus, Radio, User } from "lucide-react";
import { HOME_DESTINATIONS } from "@/lib/home-interface-rules";
import { cn } from "@/lib/utils";

const icons = [Home, Compass, Clapperboard, Plus, Radio, User];

export function BottomNav() {
  return (
    <nav id="menu-principal" tabIndex={-1} aria-label="Navigation principale" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur-md">
      <div className="mx-auto grid w-full max-w-2xl grid-cols-6 items-end px-1 pb-[env(safe-area-inset-bottom)]">
        {HOME_DESTINATIONS.map((item, index) => {
          const Icon = icons[index];
          if (!Icon) return null;
          const create = item.to === "/creer/publier";
          return <Link key={item.to} to={item.to} activeOptions={{ exact: item.to === "/" }} activeProps={{ className: "text-electric" }}
            className="group relative flex min-w-0 flex-col items-center gap-1.5 py-3 text-muted-foreground transition-colors">
            <span className={cn("flex size-7 items-center justify-center", create && "-mt-5 size-14 rounded-full bg-brand text-primary-foreground shadow-glow transition-transform active:scale-95")}><Icon className={cn("size-6", create && "size-8")} strokeWidth={create ? 2.5 : 1.75} /></span>
            <span className="text-[0.625rem] font-semibold sm:text-xs">{item.label}</span>
            <span className="absolute bottom-1 h-0.5 w-8 rounded-full bg-electric opacity-0 group-data-[status=active]:opacity-100" />
          </Link>;
        })}
      </div>
    </nav>
  );
}
