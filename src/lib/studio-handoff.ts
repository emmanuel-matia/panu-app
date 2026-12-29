/** Passage d'une capture de la caméra au Studio de montage, en mémoire seulement (jamais stocké ni envoyé). */
let pending: File[] = [];
export function handToStudio(files: File[]): void { pending = files; }
/** Rend les fichiers en attente une seule fois. */
export function takeStudioHandoff(): File[] { const out = pending; pending = []; return out; }
