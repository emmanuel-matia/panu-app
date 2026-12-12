import { Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

import { BottomNav } from "@/components/layout/BottomNav";
import { useAuth } from "@/hooks/useAuth";
import { ADMIN_GROUPS, type AdminTab, type StaffRole } from "@/lib/admin-rules";

/** Coquille de l'espace d'équipe : menu latéral bleu sur grand écran, rubriques défilantes sur téléphone. */
export function OwnerShell({ role, tabs, current, children }: { role: StaffRole; tabs: AdminTab[]; current: AdminTab; children: ReactNode }) {
  const { profile } = useAuth();
  const founder = role === "founder";
  const name = profile?.display_name ?? "";
  const groups = ADMIN_GROUPS.map((g) => ({ ...g, tabs: g.tabs.filter((t) => tabs.includes(t.id)) })).filter((g) => g.tabs.length > 0);
  const today = new Date().toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="owner-desk min-h-screen bg-background pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pl-64">
      <div className="skip-links">
        <a href="#contenu">Aller au contenu</a>
        <a href="#menu-principal">Aller au menu</a>
      </div>
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col overflow-y-auto bg-owner-nav pb-28 text-owner-nav-foreground lg:flex">
        <div className="px-5 py-5">
          <p className="font-display text-2xl font-bold tracking-wide">PANU</p>
          <p className="text-[0.6875rem] opacity-80">Connecter · Partager · Grandir</p>
        </div>
        <nav aria-label="Rubriques d'administration" className="space-y-4 px-2">
          {groups.map((g) => (
            <div key={g.title}>
              <p className="px-3 pb-1 text-xs font-semibold opacity-90">{g.title}</p>
              <ul>
                {g.tabs.map((t) => (
                  <li key={t.id}>
                    <Link
                      to="/admin"
                      search={{ onglet: t.id }}
                      aria-current={current === t.id ? "page" : undefined}
                      className={`block rounded-lg px-3 py-2 text-sm ${current === t.id ? "bg-owner-nav-active font-semibold" : "opacity-85 hover:bg-owner-nav-active/40"}`}
                    >
                      {t.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </aside>

      <header className="flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-4 lg:px-6">
        <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand font-display text-lg font-bold text-primary-foreground">
          {name.trim().charAt(0).toUpperCase() || "P"}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-lg font-bold text-foreground">Bonjour{name ? `, ${name}` : ""} !</h1>
          <p className="text-xs text-muted-foreground">
            {founder ? "Vous êtes le Fondateur et Super Administrateur de PANU." : "Espace d'administration : vous agissez dans les limites fixées par le fondateur."}
          </p>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${founder ? "bg-success/15 text-foreground" : "bg-muted text-foreground"}`}>
          <ShieldCheck aria-hidden className={`size-4 ${founder ? "text-success" : "text-accent"}`} />
          {founder ? "Compte propriétaire (OWNER)" : "Administrateur"}
        </span>
        <span className="hidden text-xs text-muted-foreground sm:inline">{today}</span>
      </header>

      <nav aria-label="Rubriques d'administration" className="flex gap-2 overflow-x-auto border-b border-border bg-surface px-4 py-2 lg:hidden">
        {groups.flatMap((g) => g.tabs).map((t) => (
          <Link
            key={t.id}
            to="/admin"
            search={{ onglet: t.id }}
            aria-current={current === t.id ? "page" : undefined}
            className={`shrink-0 rounded-full border px-4 py-2 text-xs font-semibold ${current === t.id ? "border-transparent bg-primary text-primary-foreground" : "border-border bg-surface text-surface-foreground"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <main id="contenu" tabIndex={-1} className="mx-auto w-full max-w-6xl space-y-4 px-4 py-4 outline-hidden lg:px-6">{children}</main>
      <BottomNav />
    </div>
  );
}
