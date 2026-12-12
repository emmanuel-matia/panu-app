import { createFileRoute } from "@tanstack/react-router";

import { LegalPage } from "@/components/layout/LegalPage";
import { legalDocument } from "@/lib/legal-documents";

// Adresse déclarée dans Google Play Console : affiche la politique de confidentialité officielle (même document que /confidentialite).
const doc = legalDocument("confidentialite");

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: `${doc.shortTitle} — PANU` },
      { name: "description", content: doc.description },
      { property: "og:title", content: `${doc.title} — PANU` },
      { property: "og:description", content: doc.description },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://panu.site/confidentialite" }],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return <LegalPage document={doc} />;
}
