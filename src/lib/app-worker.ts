/**
 * Service hors ligne de PANU : un seul point d'inscription.
 * Le service hors ligne (/sw.js, généré à la compilation) embarque le service de notifications
 * (/firebase-messaging-sw.js) : les deux partagent la même inscription, ce qui évite qu'ils se remplacent.
 * Jamais inscrit en développement, dans l'aperçu Lovable ou dans une fenêtre intégrée.
 */
import { messagingSenderId } from "./push-rules";

const PREVIEW_LABEL = /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/;
const PREVIEW_ROOTS = [".lovable.app", ".gpt-eng.com", ".gptengineer.run"];
const DEV_PROJECT_LABEL = /^project--[0-9a-f-]+-dev$/;

/** Vrai pour les adresses publiées (panu.site, panu-site.lovable.app), faux pour tous les aperçus Lovable. */
export function offlineAllowedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  const root = PREVIEW_ROOTS.find((r) => host.endsWith(r));
  if (root) {
    const label = host.split(".")[0] ?? "";
    if (PREVIEW_LABEL.test(label) || DEV_PROJECT_LABEL.test(label)) return false;
  }
  for (const domain of ["lovableproject.com", "lovableproject-dev.com", "beta.lovable.dev"]) {
    if (host === domain || host.endsWith(`.${domain}`)) return false;
  }
  return true;
}

function firebaseQuery(): string {
  const env = (name: string) => (import.meta.env[`VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_${name}`] as string | undefined) ?? "";
  const appId = env("APP_ID");
  return new URLSearchParams({
    apiKey: env("WEB_API_KEY"),
    projectId: env("PROJECT_ID"),
    appId,
    messagingSenderId: messagingSenderId(appId),
  }).toString();
}

function inIframe(): boolean {
  try {
    return window.top !== window.self;
  } catch {
    return true;
  }
}

/** Le service hors ligne peut-il être inscrit sur cette page ? */
export function offlineWorkerAllowed(): boolean {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return false;
  if (!import.meta.env.PROD || inIframe()) return false;
  if (!offlineAllowedHost(window.location.hostname)) return false;
  return new URLSearchParams(window.location.search).get("sw") !== "off";
}

/** Adresse du service à inscrire : hors ligne + notifications sur le site publié, notifications seules ailleurs. */
export function appWorkerUrl(): string {
  return `${offlineWorkerAllowed() ? "/sw.js" : "/firebase-messaging-sw.js"}?${firebaseQuery()}`;
}

async function removeOfflineWorkers(): Promise<void> {
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(
    registrations
      .filter((r) => [r.active, r.waiting, r.installing].some((w) => w && new URL(w.scriptURL).pathname === "/sw.js"))
      .map((r) => r.unregister()),
  );
}

/** Inscrit le service hors ligne sur le site publié ; le retire partout ailleurs. */
export async function registerOfflineWorker(): Promise<"registered" | "refused" | "unsupported"> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return "unsupported";
  if (!offlineWorkerAllowed()) {
    await removeOfflineWorkers().catch(() => undefined);
    return "refused";
  }
  const registration = await navigator.serviceWorker.register(appWorkerUrl());
  try {
    // La page ouverte avant la prise de contrôle n'est pas encore en cache : on l'ajoute.
    const cache = await caches.open(`workbox-runtime-${registration.scope}`);
    const path = window.location.pathname;
    if (!(await cache.match(path))) await cache.add(path);
  } catch {
    /* Sans importance : la page sera mise en cache à la prochaine visite. */
  }
  return "registered";
}
