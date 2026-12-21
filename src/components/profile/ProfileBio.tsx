import { useEffect, useRef, useState } from "react";

/** Biographie compacte : deux lignes, puis « Voir plus » / « Voir moins » quand le texte dépasse. Le texte enregistré reste entier. */
export function ProfileBio({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, open]);

  return (
    <div className="mt-3">
      <p ref={ref} className={`text-[0.9375rem] leading-snug break-words whitespace-pre-line text-surface-foreground ${open ? "" : "line-clamp-2"}`}>{text}</p>
      {long ? (
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mt-0.5 text-sm font-semibold text-accent">
          {open ? "Voir moins" : "Voir plus"}
        </button>
      ) : null}
    </div>
  );
}
