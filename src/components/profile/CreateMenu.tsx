import { Link } from "@tanstack/react-router";
import { Clapperboard, GitFork, ImageIcon, LayoutTemplate, Music2, Plus, Sparkles, Type, Video, Zap } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const tile = "flex min-w-0 flex-col items-center gap-2 rounded-2xl border border-border bg-surface px-2 py-3 text-center text-xs font-semibold text-surface-foreground hover:bg-muted";
function Icon({ children }: { children: ReactNode }) {
  return <span className="flex size-11 items-center justify-center rounded-full bg-brand text-primary-foreground">{children}</span>;
}

/** Grand bouton « + » du profil : ouvre le menu de création, chaque entrée mène à l'outil existant. */
export function CreateMenu() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <div className="flex flex-col items-center px-4 py-6 text-center">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Créer : ouvrir le menu de création"
        className="flex size-20 items-center justify-center rounded-full bg-brand text-primary-foreground shadow-glow transition-transform active:scale-95"
      >
        <Plus className="size-10" strokeWidth={2.5} />
      </button>
      <p className="mt-3 font-display text-lg font-bold text-foreground">Créer</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">Publiez des vidéos, des photos ou partagez une pensée avec votre communauté.</p>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="mx-auto max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl">
          <SheetHeader className="text-left">
            <SheetTitle>Créer</SheetTitle>
            <SheetDescription>Choisissez ce que vous voulez publier.</SheetDescription>
          </SheetHeader>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <Link to="/creer/publier" search={{ mode: "video" }} onClick={close} className={tile}><Icon><Video className="size-5" /></Icon>Créer une vidéo</Link>
            <Link to="/creer/camera" onClick={close} className={tile}><Icon><Clapperboard className="size-5" /></Icon>Créer un Reel</Link>
            <Link to="/creer/publier" search={{ mode: "photo" }} onClick={close} className={tile}><Icon><ImageIcon className="size-5" /></Icon>Publier une photo</Link>
            <Link to="/creer/publier" search={{ mode: "texte" }} onClick={close} className={tile}><Icon><Type className="size-5" /></Icon>Publier un texte</Link>
            <Link to="/creer/publier" search={{ mode: "story" }} onClick={close} className={tile}><Icon><Zap className="size-5" /></Icon>Créer une Story</Link>
            <Link to="/decouvrir" search={{ filtre: "videos" }} onClick={close} className={tile}><Icon><GitFork className="size-5" /></Icon>Créer un relais</Link>
            <Link to="/creer/video" search={{ mode: "ai" }} onClick={close} className={tile}><Icon><Sparkles className="size-5" /></Icon>Créer avec l'IA</Link>
            <Link to="/creer/son" onClick={close} className={tile}><Icon><Music2 className="size-5" /></Icon>Contenu musical</Link>
            <p className={`${tile} opacity-60 hover:bg-surface`} aria-label="Créer un modèle : bientôt disponible">
              <span className="flex size-11 items-center justify-center rounded-full border border-border text-muted-foreground"><LayoutTemplate className="size-5" /></span>
              Créer un modèle
              <span className="rounded-full border border-border px-2 py-0.5 text-[0.625rem] font-medium text-muted-foreground">Bientôt</span>
            </p>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Relais : choisissez une vidéo, puis « Partager » et « Collage » ou « Duo ».</p>
        </SheetContent>
      </Sheet>
    </div>
  );
}
