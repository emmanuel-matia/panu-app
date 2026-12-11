import { createFileRoute, Link } from "@tanstack/react-router";
import { Bot, Camera, Clapperboard, FolderOpen, Image, Music, PenLine, ArrowRight, Sparkles, Video } from "lucide-react";
import { useState } from "react";
import { ActionButton } from "@/components/common/ActionButton";
import { CreationDrafts } from "@/components/create/CreationDrafts";

import { AppShell } from "@/components/layout/AppShell";

export const Route = createFileRoute("/_authenticated/creer")({
  head: () => ({
    meta: [
      { title: "Créer — PANU" },
      {
        name: "description",
        content:
          "Publiez vos vidéos, photos, textes et stories. Retrouvez vos brouillons et le Studio IA indépendant.",
      },
      { property: "og:title", content: "Créer — PANU Studio" },
      { property: "og:description", content: "Des outils puissants pour réaliser vos idées sur PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CreerPage,
});

const className =
  "flex min-w-0 flex-col items-center gap-2 rounded-lg py-3 text-center transition-colors hover:bg-muted";

function Item({ icon: Icon, titre, detail }: { icon: typeof Video; titre: string; detail: string }) {
  return (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-accent">
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <span className="min-w-0 w-full">
        <span className="block text-sm font-semibold text-foreground">{titre}</span>
        {detail ? <span className="block text-xs text-muted-foreground">{detail}</span> : null}
      </span>
    </>
  );
}

function CreerPage() {
  const [drafts, setDrafts] = useState(false);
  const [studio, setStudio] = useState(false);
  return (
    <AppShell title="Créer">
      <div className="space-y-6 px-4 py-5">
        <section aria-label="Espaces de création" className="grid grid-cols-2 gap-3">
          <Link to="/creer/camera" className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-4">
            <Camera className="size-9 text-accent" strokeWidth={1.5} />
            <h1 className="text-base font-bold">CAMÉRA</h1>
            <span className="text-sm text-muted-foreground">Photo et vidéo</span>
            <ArrowRight className="mt-auto size-5 text-accent" />
          </Link>
          <ActionButton variant="outline" aria-expanded={studio} onClick={() => setStudio(!studio)} className="h-auto min-w-0 flex-col items-start gap-3 rounded-lg p-4 text-left whitespace-normal">
            <Clapperboard className="size-9 text-accent" strokeWidth={1.5} />
            <span className="text-base font-bold">STUDIO DE CRÉATION</span>
            <span className="text-sm font-normal text-muted-foreground">Photos, vidéos et son</span>
            <ArrowRight className="mt-auto size-5 text-accent" />
          </ActionButton>
        </section>
        {studio ? <section aria-label="Studio de création" className="grid grid-cols-2 gap-3 border-y border-border py-4">
          <Link to="/creer/publication" search={{ type: "photos" }} className={className}><Item icon={Image} titre="Photos et montage" detail="" /></Link>
          <Link to="/creer/video" className={className}><Item icon={Video} titre="Montage vidéo" detail="" /></Link>
          <Link to="/creer/video" search={{ audio: true }} className={className}><Item icon={Music} titre="Importer un son" detail="" /></Link>
          <ActionButton variant="ghost" onClick={() => setDrafts(!drafts)} aria-expanded={drafts} className="h-auto flex-col py-3"><Item icon={FolderOpen} titre="Brouillons" detail="" /></ActionButton>
        </section> : null}
        {!studio ? <section className="space-y-4">
          <h2 className="text-lg font-semibold">Publier un contenu</h2>
          <div className="grid grid-cols-4 gap-1">
            <Link to="/creer/video" className={className}><Item icon={Video} titre="Vidéo / Reel" detail="" /></Link>
            <Link to="/creer/publication" search={{ type: "photos" }} className={className}><Item icon={Image} titre="Photos" detail="" /></Link>
            <Link to="/creer/publication" search={{ type: "texte" }} className={className}><Item icon={PenLine} titre="Texte" detail="" /></Link>
            <Link to="/creer/story" className={className}><Item icon={Clapperboard} titre="Story" detail="" /></Link>
          </div>
          {!studio ? <ActionButton variant="outline" className="w-full gap-2" aria-expanded={drafts} onClick={() => setDrafts(!drafts)}><FolderOpen className="size-5" />Brouillons</ActionButton> : null}
          {drafts ? <CreationDrafts /> : null}
        </section> : null}
        {studio && drafts ? <CreationDrafts /> : null}
        <section className="space-y-3 border-t border-border pt-5">
          <h2 className="text-lg font-semibold">Créer avec l’IA</h2>
          <Link to="/creer/video" search={{ mode: "ai" }} className="flex items-center gap-3 py-3"><Sparkles className="size-7 text-accent" /><span className="font-semibold">Studio IA</span><span className="ml-auto text-sm text-muted-foreground">Ouvrir →</span></Link>
          <Link to="/assistant" className="flex items-center gap-3 py-3"><Bot className="size-7 text-accent" /><span className="font-semibold">Assistant IA</span><span className="ml-auto text-sm text-muted-foreground">Ouvrir →</span></Link>
        </section>
        <Link to="/modeles" className="flex items-center justify-between border-t border-border py-4 text-lg font-semibold">Modèles <Clapperboard className="size-5 text-accent" /></Link>
      </div>
    </AppShell>
  );
}
