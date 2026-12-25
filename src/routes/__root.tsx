import { getShareSettings } from "@/lib/share-settings.functions";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { AuthProvider } from "../hooks/useAuth";
import { Toaster } from "../components/ui/sonner";
import { NetworkBanner } from "../components/common/NetworkBanner";
import { PrefsEffects } from "../components/layout/PrefsEffects";
import { AudienceBeacon } from "../components/layout/AudienceBeacon";
import { ConsentBanner } from "../components/layout/ConsentBanner";
import { PhonePrompt } from "../components/auth/PhonePrompt";
import { SuspendedGate } from "../components/layout/SuspendedGate";
import { IntegrityBridge } from "../components/layout/IntegrityBridge";
import { APPEARANCE_BOOT_SCRIPT } from "../lib/appearance";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { GiftNotificationBridge } from '../features/gifts/GiftNotificationBridge';
import { LiveInviteBridge } from '../features/live/LiveInviteBridge';
import { CallBridge } from '../features/communication/CallBridge';
import { UniversalAccess } from "../components/layout/UniversalAccess";
import { AssistantLauncher } from "../components/ai/AssistantLauncher";
import { COMPAT_CHECK_SCRIPT } from "../lib/browser-compat";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page introuvable</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Cette page n'existe pas ou a été déplacée.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Retour à l'accueil
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    setOffline(!navigator.onLine);
    // Dès que la connexion revient, la page est rechargée d'elle-même.
    const retry = () => {
      setOffline(false);
      void router.invalidate();
      reset();
    };
    const lost = () => setOffline(true);
    window.addEventListener("online", retry);
    window.addEventListener("offline", lost);
    return () => {
      window.removeEventListener("online", retry);
      window.removeEventListener("offline", lost);
    };
  }, [router, reset]);
  useEffect(() => {
    if (!navigator.onLine) return;
    reportLovableError(error instanceof Error ? error : new Error(String(error)), { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {offline ? "Vous êtes hors ligne" : "Cette page ne s'est pas chargée"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {offline
            ? "Cette page n'a pas encore été ouverte sur ce téléphone avec Internet. Elle s'affichera dès que la connexion reviendra."
            : "Un problème est survenu. Réessayez, ou revenez à l'accueil."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Réessayer
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Accueil
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: () => getShareSettings().catch(() => null),
  head: ({ loaderData: s }) => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#050a2e" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "PANU" },
      { title: s?.defaultTitle ?? "PANU — Plateforme Africaine Numérique" },
      { name: "description", content: s?.defaultDescription ?? "PANU : créez, partagez, apprenez, achetez et gagnez. Tout dans un seul espace." },
      { property: "og:title", content: s?.defaultTitle ?? "PANU — Plateforme Africaine Numérique" },
      { property: "og:description", content: s?.defaultDescription ?? "Créez. Partagez. Apprenez. Achetez. Gagnez. Tout dans un seul espace." },
      { property: "og:site_name", content: s?.siteName ?? "PANU" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      ...(s?.twitterHandle ? [{ name: "twitter:site", content: s.twitterHandle }] : []),
      ...(s?.logoPath ? [{ property: "og:logo", content: "https://panu.site/api/public/og/site/logo" }] : []),
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Sora:wght@500;600;700&family=Manrope:wght@400;500;600;700&display=swap",
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_BOOT_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        <noscript>
          <p style={{ margin: 0, padding: "12px 16px", background: "#1e1b4b", color: "#fff", font: "14px/1.5 sans-serif" }}>
            PANU a besoin de JavaScript pour fonctionner. Activez-le dans votre navigateur, ou désactivez le mode d'économie
            extrême (Opera Mini) pour ce site.
          </p>
        </noscript>
        <p id="panu-compat" hidden suppressHydrationWarning style={{ margin: 0, padding: "12px 16px", background: "#1e1b4b", color: "#fff", font: "14px/1.5 sans-serif" }}>
          Ce navigateur est trop ancien pour afficher PANU correctement : des écrans ou des boutons peuvent ne pas
          fonctionner. Utilisez une version récente de Chrome, Firefox, Safari ou Samsung Internet.
        </p>
        <script dangerouslySetInnerHTML={{ __html: COMPAT_CHECK_SCRIPT }} />
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <Outlet />
        <GiftNotificationBridge />
        <LiveInviteBridge />
        <CallBridge />
        <PrefsEffects />
        <AudienceBeacon />
        <ConsentBanner />
        <PhonePrompt />
        <AssistantLauncher />
        <SuspendedGate />
        <IntegrityBridge />
        <UniversalAccess />
        <NetworkBanner />
        <Toaster position="top-center" />
      </AuthProvider>
    </QueryClientProvider>
  );
}
