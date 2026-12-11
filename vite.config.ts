// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { fileURLToPath } from "node:url";

import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  vite: {
    plugins: [
      // Service hors ligne (/sw.js), inscrit uniquement par src/lib/app-worker.ts sur le site publié.
      VitePWA({
        registerType: "autoUpdate",
        injectRegister: null,
        filename: "sw.js",
        outDir: "dist/client",
        manifest: false,
        devOptions: { enabled: false },
        workbox: {
          // Les notifications partagent l'inscription du service hors ligne (une seule par site).
          importScripts: ["/firebase-messaging-sw.js"],
          navigateFallback: null,
          // Rien n'est téléchargé d'avance en dehors des styles : le reste est gardé au fil de l'utilisation,
          // pour ne pas consommer le forfait des connexions lentes.
          globPatterns: ["assets/*.css"],
          runtimeCaching: [
            {
              // Pages : réseau d'abord, copie gardée en secours (jamais l'inverse).
              urlPattern: ({ request, url }) =>
                request.mode === "navigate" && !url.pathname.startsWith("/~oauth") && !url.pathname.startsWith("/api/"),
              handler: "NetworkFirst",
              options: { networkTimeoutSeconds: 10 },
            },
            {
              urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/assets/"),
              handler: "CacheFirst",
              options: { cacheName: "panu-assets", expiration: { maxEntries: 250, maxAgeSeconds: 60 * 60 * 24 * 30 } },
            },
            {
              urlPattern: ({ url, sameOrigin }) => sameOrigin && (url.pathname.startsWith("/icons/") || url.pathname === "/favicon.png" || url.pathname === "/manifest.webmanifest"),
              handler: "StaleWhileRevalidate",
              options: { cacheName: "panu-icons" },
            },
            {
              urlPattern: ({ url }) => url.origin === "https://fonts.googleapis.com" || url.origin === "https://fonts.gstatic.com",
              handler: "StaleWhileRevalidate",
              options: { cacheName: "panu-fonts", expiration: { maxEntries: 20 } },
            },
          ],
        },
      }),
    ],
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  nitro: {
    // tsyringe (via @simplewebauthn/server -> @peculiar/x509) throws at load time without a
    // Reflect metadata API, and the production bundle loads it at Worker startup, which made
    // every page of the published site return 500. Point it at a wrapper that installs the
    // shim first (src/lib/tsyringe-entry.ts). The extra `alias` key is forwarded to nitro.
    alias: { tsyringe: fileURLToPath(new URL("./src/lib/tsyringe-entry.ts", import.meta.url)) },
  } as Record<string, unknown>,
});
