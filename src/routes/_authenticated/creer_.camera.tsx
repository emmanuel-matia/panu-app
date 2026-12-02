import { createFileRoute } from "@tanstack/react-router";
import { ClientOnly } from "@tanstack/react-router";
import { CameraStudio } from "@/components/create/CameraStudio";
export const Route = createFileRoute("/_authenticated/creer_/camera")({
  head: () => ({ meta: [{ title: "Caméra — PANU" }, { name: "description", content: "Filmez et photographiez avec effets, filtres et écran vert sur PANU." }, { property: "og:title", content: "Caméra créative — PANU" }, { property: "og:description", content: "Capture photo et vidéo personnelle avec filtres et écran vert." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <ClientOnly fallback={null}><CameraStudio /></ClientOnly>,
});
