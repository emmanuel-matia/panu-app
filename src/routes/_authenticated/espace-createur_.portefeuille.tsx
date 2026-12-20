import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { CreatorWallet } from "@/features/creator/CreatorWallet";

export const Route = createFileRoute("/_authenticated/espace-createur_/portefeuille")({
  head: () => ({
    meta: [
      { title: "Mon portefeuille — Espace Créateur PANU" },
      { name: "description", content: "Vos gains en attente, disponibles et retirés sur PANU, vos demandes de retrait et leurs conditions." },
      { property: "og:title", content: "Mon portefeuille — Espace Créateur PANU" },
      { property: "og:description", content: "Vos gains en attente, disponibles et retirés sur PANU, vos demandes de retrait et leurs conditions." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WalletPage,
});

function WalletPage() {
  return (
    <AppShell title="Mon portefeuille" headerAction={<Link to="/espace-createur" aria-label="Retour à l’Espace Créateur" className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground"><ArrowLeft className="size-4" strokeWidth={1.75} /></Link>}>
      <div className="px-4 py-4">
        <CreatorWallet />
      </div>
    </AppShell>
  );
}
