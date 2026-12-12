import { createFileRoute, Link } from "@tanstack/react-router";

import { CHILD_SAFETY_POLICY as policy, LEGAL_PUBLISHER } from "@/lib/legal-documents";

export const Route = createFileRoute("/child-safety")({
  head: () => ({
    meta: [
      { title: `${policy.title} — PANU` },
      { name: "description", content: policy.description },
      { property: "og:title", content: `${policy.title} — PANU` },
      { property: "og:description", content: policy.description },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ChildSafetyPage,
});

function ChildSafetyPage() {
  return (
    <main className="min-h-screen bg-background px-5 py-6 text-foreground">
      <div className="mx-auto w-full max-w-2xl space-y-6">
        <Link to="/bienvenue" className="text-sm text-accent underline">Accueil PANU</Link>
        <header className="space-y-3">
          <h1 className="font-display text-2xl font-bold">{policy.title}</h1>
          <p className="text-sm text-muted-foreground">Politique de PANU — Éditeur : {LEGAL_PUBLISHER.name}. Responsable : {LEGAL_PUBLISHER.manager}.</p>
          <p className="text-xs text-muted-foreground">Entrée en vigueur : {policy.effectiveDate}.</p>
        </header>
        {policy.articles.map((article) => (
          <section key={article.title} className="space-y-3 text-sm leading-relaxed text-muted-foreground">
            <h2 className="text-base font-semibold text-foreground">{article.title}</h2>
            {article.blocks.map((block) => <p key={block}>{block}</p>)}
          </section>
        ))}
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-4 text-sm leading-relaxed">
          <h2 className="text-base font-semibold">6. Contact officiel</h2>
          <p>Pour les questions et alertes relatives à la protection des enfants, contactez l’éditeur de PANU à son adresse générale officielle :</p>
          <a href={`mailto:${LEGAL_PUBLISHER.email}`} className="break-all text-accent underline">{LEGAL_PUBLISHER.email}</a>
          <p className="text-muted-foreground">Cette page ne crée pas d’adresse dédiée, de nouveau formulaire ni de nouveau système de signalement.</p>
        </section>
        <section className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <h2 className="text-base font-semibold text-foreground">7. Données et navigation sur cette page</h2>
          <p>Les signalements sont transmis à PANU pour leur examen. Les informations envoyées par e-mail sont reçues par ETS GREEN MATIA via Gmail (Google). N’envoyez que les renseignements nécessaires, sans joindre de contenu pédocriminel.</p>
          <p>Lovable collecte les statistiques de visite pour nous. Elles n’utilisent aucun cookie, ne stockent rien sur votre appareil, ne conservent pas les adresses IP et ne permettent pas de vous identifier. <a href="https://lovable.dev/privacy" className="text-accent underline">La politique de confidentialité de Lovable</a> explique comment ces données sont traitées.</p>
          <p>Nous enregistrons les clics et autres actions pour chaque visiteur, sauf si son navigateur transmet un signal Global Privacy Control. Nous comptons les statistiques de base pour chaque visiteur : pages visitées, temps passé sur les pages, vitesse de chargement et erreurs. Cela n’utilise aucun cookie et ne permet pas de vous identifier.</p>
          <p>Les statistiques comprennent aussi la provenance, le pays, le navigateur, le système d’exploitation et le type d’appareil. Les données détaillées sont conservées 90 jours et les résumés quotidiens un an.</p>
          <p>Notre hébergeur dépose un seul cookie strictement nécessaire. Il garantit que chaque page chargée provient de la même version du site. Il ne contient aucune information vous concernant et expire dans un délai de 7 jours.</p>
          <p>Les polices sont chargées auprès de Google Fonts : votre navigateur transmet à Google les informations techniques nécessaires à cette requête, notamment votre adresse IP. Si vous vous connectez à PANU, Lovable Cloud conserve les informations de session sur votre appareil pour vous garder connecté ; aucune connexion n’est nécessaire pour consulter cette politique.</p>
          <p>Pour les autres traitements liés à l’utilisation de PANU, consultez la <Link to="/confidentialite" className="text-accent underline">politique de confidentialité</Link>.</p>
        </section>
        <nav aria-label="Documents complémentaires" className="flex flex-wrap gap-4 border-t border-border pt-6 text-sm">
          <Link to="/regles-communaute" className="text-accent underline">Règles communautaires</Link>
          <Link to="/documents-legaux" className="text-accent underline">Documents légaux</Link>
        </nav>
      </div>
    </main>
  );
}
