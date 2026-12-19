import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, MoreVertical, Share2 } from "lucide-react";
import { toast } from "sonner";

import { SoundPublisher } from "@/components/create/SoundPublisher";
import { AppShell } from "@/components/layout/AppShell";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { shareLink } from "@/lib/share-link";

export const Route = createFileRoute("/_authenticated/creer_/son")({
  head: () => ({
    meta: [
      { title: "Importer une musique — PANU" },
      { name: "description", content: "Publiez votre musique ou votre son original sur PANU pour que les créateurs l'utilisent dans leurs vidéos." },
      { property: "og:title", content: "Importer une musique — PANU" },
      { property: "og:description", content: "Ajoutez une musique ou un son original et partagez-le avec les créateurs PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SoundPage,
});

const iconButton = "flex size-10 items-center justify-center rounded-full border border-border text-foreground";

function SoundPage() {
  const [formKey, setFormKey] = useState(0);
  async function share() {
    const url = `${window.location.origin}/creer/son`;
    const outcome = await shareLink({ url, title: "Importer une musique sur PANU" });
    if (outcome === "copied") toast.success("Lien copié");
    else if (outcome === "failed") window.prompt("Copiez le lien :", url);
  }
  return (
    <AppShell
      title="Importer une musique"
      header={
        <header className="sticky top-0 z-20 border-b border-border bg-background/85 px-3 py-2.5 backdrop-blur-md">
          <div className="mx-auto grid w-full max-w-2xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
            <Link to="/creer" aria-label="Retour à Créer" className={iconButton}>
              <ArrowLeft className="size-5" />
            </Link>
            <h1 className="truncate text-center text-base font-bold text-foreground">Importer une musique</h1>
            <div className="flex gap-1.5">
              <button type="button" aria-label="Partager cette page" onClick={() => void share()} className={iconButton}>
                <Share2 className="size-5" />
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger aria-label="Plus d'options" className={iconButton}>
                  <MoreVertical className="size-5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem asChild>
                    <Link to="/profil">Mes publications</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setFormKey((key) => key + 1)}>Recommencer</DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/conditions">Conditions de service</Link>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>
      }
    >
      <div className="welcome-night min-h-[calc(100dvh-7.5rem)] w-full px-3 py-4">
        <div className="mb-4 px-1">
          <h2 className="text-lg leading-tight font-bold">Ajouter une musique ou un son original</h2>
          <p className="mt-1 text-sm text-muted-foreground">Partagez votre musique pour que les créateurs l'utilisent dans leurs vidéos</p>
        </div>
        <SoundPublisher key={formKey} />
      </div>
    </AppShell>
  );
}
