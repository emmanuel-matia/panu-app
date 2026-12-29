import { Download, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { usePaymentAccess } from "@/hooks/usePaymentAccess";
import { saveWithNotice } from "@/lib/download-file";
import { canExportClean } from "@/lib/watermark-rules";
import { watermarkImage, watermarkVideo } from "@/lib/watermark";
import { cn } from "@/lib/utils";

/**
 * Téléchargement d'une création PANU IA : le logo PANU est incrusté dans le fichier remis.
 * Seuls les abonnés Premium et Pro peuvent retirer le filigrane de leurs propres créations.
 */
export function CreationDownload({ url, kind, name, className }: { url: string; kind: "image" | "video"; name: string; className?: string }) {
  const { plan } = usePaymentAccess();
  const mayClean = canExportClean({ isAuthor: true, plan });
  const [clean, setClean] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const busy = progress !== null;

  async function download() {
    if (busy) return;
    setProgress(0);
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error("Création introuvable. Générez-la à nouveau.");
      const original = await response.blob();
      const out = clean && mayClean ? original : kind === "image" ? await watermarkImage(original) : await watermarkVideo(original, setProgress);
      const ext = out.type.includes("webm") ? "webm" : out.type.includes("mp4") ? "mp4" : out.type.includes("jpeg") ? "jpg" : out.type.includes("webp") ? "webp" : "png";
      setProgress(null);
      await saveWithNotice(out, `${name}.${ext}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Téléchargement impossible. Réessayez.");
    } finally {
      setProgress(null);
    }
  }

  return (
    <div className="space-y-1.5">
      <button type="button" disabled={busy} onClick={() => void download()} className={cn("flex w-full items-center justify-center gap-2 text-sm font-medium text-accent disabled:opacity-60", className)}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
        {busy ? (kind === "video" ? `Ajout du logo PANU… ${Math.round((progress ?? 0) * 100)} %` : "Préparation…") : "Télécharger"}
      </button>
      {mayClean ? (
        <label className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={clean} disabled={busy} onChange={(e) => setClean(e.target.checked)} className="size-4 accent-primary" />
          Sans filigrane (Premium / Pro)
        </label>
      ) : (
        <p className="text-center text-[0.6875rem] text-muted-foreground">Le fichier porte le logo PANU.{kind === "video" ? " Gardez PANU à l'écran pendant la préparation." : ""}</p>
      )}
    </div>
  );
}
