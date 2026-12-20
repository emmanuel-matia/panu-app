import { createFileRoute } from "@tanstack/react-router";

import { LegalPage } from "@/components/layout/LegalPage";
import { legalDocument } from "@/lib/legal-documents";

// Adresse déclarée dans Meta for Developers : affiche la politique de confidentialité officielle (même document que /confidentialite), sans connexion.
const doc = legalDocument("confidentialite");

export const Route = createFileRoute("/privacy-policy")({
  head: () => ({
    meta: [
      { title: `${doc.title} — PANU` },
      { name: "description", content: doc.description },
      { name: "robots", content: "index, follow" },
      { property: "og:title", content: `${doc.title} — PANU` },
      { property: "og:description", content: doc.description },
      { property: "og:type", content: "article" },
      { property: "og:url", content: "https://panu.site/privacy-policy" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://panu.site/privacy-policy" }],
  }),
  component: PrivacyPolicyPage,
});

function PrivacyPolicyPage() {
  return <LegalPage document={doc} />;
}
