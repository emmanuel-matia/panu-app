import { createFileRoute, redirect } from "@tanstack/react-router";

/** Ancienne adresse du Tableau de bord : ses statistiques vivent désormais dans l'Espace Créateur. */
export const Route = createFileRoute("/_authenticated/tableau-de-bord")({
  beforeLoad: () => {
    throw redirect({ to: "/espace-createur/statistiques", replace: true });
  },
});
