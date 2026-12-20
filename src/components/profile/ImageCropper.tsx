import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { CROP_MAX_ZOOM, PROFILE_IMAGE_SHAPES, cropSource, type ProfileImageKind } from "@/lib/profile-rules";
import { cn } from "@/lib/utils";

/** Recadrage d'une photo de profil ou de couverture : on déplace l'image dans le cadre et on règle le zoom. */
export function ImageCropper({
  file,
  kind,
  busy = false,
  onCancel,
  onDone,
}: {
  file: File | null;
  kind: ProfileImageKind;
  busy?: boolean;
  onCancel: () => void;
  onDone: (cropped: File) => void;
}) {
  const shape = PROFILE_IMAGE_SHAPES[kind];
  const [src, setSrc] = useState<string | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [failed, setFailed] = useState(false);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    setImage(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setFailed(false);
    if (!file) {
      setSrc(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!node) return;
    const measure = () => setFrame({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);

  const ready = image !== null && frame.width > 0 && frame.height > 0;
  const crop = ready ? cropSource({ width: image.naturalWidth, height: image.naturalHeight }, frame, zoom, offset) : null;

  function move(x: number, y: number) {
    if (!image || !ready) return;
    setOffset(cropSource({ width: image.naturalWidth, height: image.naturalHeight }, frame, zoom, { x, y }).offset);
  }
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, ox: crop?.offset.x ?? 0, oy: crop?.offset.y ?? 0 };
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (start) move(start.ox + event.clientX - start.x, start.oy + event.clientY - start.y);
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[event.key];
    if (!step || !crop) return;
    event.preventDefault();
    move(crop.offset.x + (step[0] ?? 0), crop.offset.y + (step[1] ?? 0));
  }

  function confirm() {
    if (!image || !crop) return;
    const canvas = document.createElement("canvas");
    canvas.width = shape.width;
    canvas.height = shape.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return setFailed(true);
    ctx.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, shape.width, shape.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return setFailed(true);
        onDone(new File([blob], `${kind}.jpg`, { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.9,
    );
  }

  return (
    <Dialog open={file !== null} onOpenChange={(open) => { if (!open && !busy) onCancel(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{kind === "avatar" ? "Recadrer la photo de profil" : "Recadrer la photo de couverture"}</DialogTitle>
          <DialogDescription>Faites glisser l'image pour la placer, puis réglez le zoom.</DialogDescription>
        </DialogHeader>
        <div
          ref={setNode}
          role="group"
          tabIndex={0}
          aria-label="Zone de recadrage : faites glisser ou utilisez les flèches"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => { drag.current = null; }}
          onPointerCancel={() => { drag.current = null; }}
          onKeyDown={onKeyDown}
          className={cn(
            "relative mx-auto cursor-grab touch-none overflow-hidden border-2 border-primary/50 bg-muted select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden active:cursor-grabbing",
            kind === "avatar" ? "aspect-square w-64 max-w-full rounded-full" : "aspect-[3/1] w-full rounded-xl",
          )}
        >
          {src ? (
            <img
              src={src}
              alt=""
              draggable={false}
              onLoad={(event) => setImage(event.currentTarget)}
              onError={() => setFailed(true)}
              className="pointer-events-none absolute max-w-none"
              style={
                crop && image
                  ? {
                      width: image.naturalWidth * crop.scale,
                      height: image.naturalHeight * crop.scale,
                      left: (frame.width - image.naturalWidth * crop.scale) / 2 + crop.offset.x,
                      top: (frame.height - image.naturalHeight * crop.scale) / 2 + crop.offset.y,
                    }
                  : { opacity: 0 }
              }
            />
          ) : null}
        </div>
        <label className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 text-xs font-medium text-muted-foreground">
          Zoom
          <Slider
            aria-label="Zoom"
            min={1}
            max={CROP_MAX_ZOOM}
            step={0.05}
            value={[zoom]}
            onValueChange={(value) => { setZoom(value[0] ?? 1); move(offset.x, offset.y); }}
          />
        </label>
        {failed ? <p role="alert" className="text-sm text-destructive">Cette image ne peut pas être recadrée. Choisissez-en une autre.</p> : null}
        <DialogFooter className="gap-2">
          <button type="button" onClick={onCancel} disabled={busy} className="h-10 rounded-full border border-border px-5 text-sm font-semibold text-surface-foreground disabled:opacity-50">
            Annuler
          </button>
          <button type="button" onClick={confirm} disabled={!ready || busy} className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            {busy ? "Enregistrement…" : "Utiliser cette photo"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
