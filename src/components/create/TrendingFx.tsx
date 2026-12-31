import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";

import { FxThumb } from "@/components/create/studio/FxLibrary";
import { loadFxDemo } from "@/lib/fx-demo";
import { searchFx } from "@/lib/fx-library";

type Demo = Awaited<ReturnType<typeof loadFxDemo>>;
const NONE: ReadonlySet<string> = new Set();

/** « Effets tendance » : la rubrique Tendance de la bibliothèque d'effets, avec le vrai rendu de chaque effet. */
export default function TrendingFx() {
  const [demo, setDemo] = useState<Demo | null>(null);
  useEffect(() => {
    let on = true;
    loadFxDemo().then((d) => on && setDemo(d), () => undefined);
    return () => { on = false; };
  }, []);
  const list = useMemo(() => searchFx("tendance", "", NONE).slice(0, 12), []);
  return (
    <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {list.map((f) => (
        <li key={f.id} className="w-[23%] min-w-20 shrink-0">
          <Link to="/creer/montage" search={{ outil: "effets", effet: f.id }} aria-label={`Essayer l'effet ${f.label}`} className="block">
            <FxThumb id={f.id} demo={demo} className="aspect-square rounded-2xl object-cover" />
            <span className="mt-1 block truncate text-center text-[0.6875rem] font-semibold">{f.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
