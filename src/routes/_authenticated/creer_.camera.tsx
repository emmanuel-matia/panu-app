import { createFileRoute } from "@tanstack/react-router";
import { ClientOnly } from "@tanstack/react-router";
import { CameraStudio } from "@/components/create/CameraStudio";
export const Route = createFileRoute("/_authenticated/creer_/camera")({
  head: () => ({ meta: [{ title: "Caméra — PANU" }, { name: "description", content: "Filmez et photographiez avec effets, filtres et écran vert sur PANU." }] }),
  component: () => <ClientOnly fallback={null}><CameraStudio /></ClientOnly>,
});
