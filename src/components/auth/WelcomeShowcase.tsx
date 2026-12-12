import {
  Gift,
  Heart,
  MessageCircle,
  Play,
  Radio,
  ShoppingBag,
  Sparkles,
  Trophy,
  Tv,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

interface Universe {
  name: string;
  text: string;
  icon: LucideIcon;
  /** Univers annoncé mais pas encore ouvert : affiché avec la mention « Bientôt ». */
  soon?: boolean;
}

/** Univers de PANU présentés avant l'inscription. Ceux qui ne sont pas encore ouverts portent « Bientôt ». */
const UNIVERSES: Universe[] = [
  { name: "PANU Social", text: "Publications, stories et amis réunis au même endroit.", icon: Users },
  { name: "PANU Vidéos", text: "Un fil de vidéos à faire défiler sans fin.", icon: Play },
  { name: "PANU LIVE", text: "Des directs et des cadeaux virtuels pour les créateurs.", icon: Radio },
  { name: "PANU Sport", text: "Le sport et ses moments forts dès l'accueil.", icon: Trophy },
  { name: "PANU Messenger", text: "Messages, appels audio et appels vidéo.", icon: MessageCircle },
  { name: "Studio IA", text: "Créez images, vidéos et musiques avec l'IA.", icon: Sparkles },
  { name: "PANU TV", text: "Des programmes à regarder sur PANU.", icon: Tv, soon: true },
  { name: "PANU Marketplace", text: "Acheter et vendre entre membres.", icon: ShoppingBag, soon: true },
];

const SLIDE_MS = 4000;

/** Carrousel des univers PANU : avance seul tant que les animations sont actives. */
export function WelcomeCarousel({ playing, className }: { playing: boolean; className?: string }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % UNIVERSES.length), SLIDE_MS);
    return () => window.clearInterval(id);
  }, [playing, index]);

  return (
    <section aria-label="Les univers de PANU" className={cn("w-full", className)}>
      <div className="relative h-[4.75rem] overflow-hidden rounded-2xl border border-foreground/15 bg-foreground/[0.07]">
        {UNIVERSES.map((u, i) => {
          const active = i === index;
          const Icon = u.icon;
          return (
            <div
              key={u.name}
              aria-hidden={!active}
              className={cn(
                "welcome-slide absolute inset-0 flex items-center gap-3 px-4",
                active ? "translate-x-0 opacity-100" : i < index ? "-translate-x-8 opacity-0" : "translate-x-8 opacity-0",
              )}
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand text-primary-foreground">
                <Icon className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 text-left">
                <p className="flex items-center gap-2 font-display text-base font-bold text-foreground">
                  <span className="truncate">{u.name}</span>
                  {u.soon ? (
                    <span className="shrink-0 rounded-full border border-gold/60 px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wide text-gold">
                      Bientôt
                    </span>
                  ) : null}
                </p>
                <p className="text-[0.8125rem] leading-snug text-foreground/75">{u.text}</p>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-center gap-0.5">
        {UNIVERSES.map((u, i) => (
          <button
            key={u.name}
            type="button"
            aria-label={`Afficher ${u.name}`}
            aria-current={i === index ? "true" : undefined}
            onClick={() => setIndex(i)}
            className="flex size-6 items-center justify-center"
          >
            <span
              className={cn(
                "h-1.5 rounded-full transition-all duration-300",
                i === index ? "w-5 bg-accent" : "w-1.5 bg-foreground/35",
              )}
            />
          </button>
        ))}
      </div>
    </section>
  );
}

const CHIPS: { icon: LucideIcon; label?: string; className: string; style: Record<string, string> }[] = [
  { icon: Play, className: "left-[6%] top-[12%] size-12 bg-brand", style: { "--tilt": "-10deg", "--delay": "0s" } },
  { icon: Heart, className: "right-[7%] top-[8%] size-11 bg-live-rose", style: { "--tilt": "12deg", "--delay": "-1.5s" } },
  { icon: Users, className: "right-[3%] top-[46%] size-11 bg-electric", style: { "--tilt": "8deg", "--delay": "-3s" } },
  { icon: Gift, className: "left-[3%] top-[52%] size-11 bg-gold text-gold-foreground", style: { "--tilt": "-8deg", "--delay": "-2.2s" } },
  { icon: Radio, label: "LIVE", className: "right-[12%] bottom-[6%] h-8 gap-1 px-2.5 bg-destructive", style: { "--tilt": "-6deg", "--delay": "-4s" } },
];

/** Pastilles flottantes autour du logo : vidéos, J'aime, amis, cadeaux et LIVE (décor uniquement). */
export function WelcomeChips() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {CHIPS.map((c, i) => {
        const Icon = c.icon;
        return (
          <span key={i} className={cn("welcome-chip", c.className)} style={c.style}>
            <Icon className={c.label ? "size-3.5" : "size-5"} fill={c.icon === Play || c.icon === Heart ? "currentColor" : "none"} />
            {c.label ? <span className="text-[0.6875rem] font-extrabold tracking-wide">{c.label}</span> : null}
          </span>
        );
      })}
    </div>
  );
}
