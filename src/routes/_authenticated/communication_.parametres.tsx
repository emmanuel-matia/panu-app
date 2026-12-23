import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Bell, ChevronRight, Database, HelpCircle, Info, Lock, MessageSquareText, Phone, UserRound, Users, Video, type LucideIcon } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";

export const Route = createFileRoute("/_authenticated/communication_/parametres")({
  head: () => ({
    meta: [
      { title: "Paramètres de Communication — PANU" },
      { name: "description", content: "Réglages des messages, des appels et des notifications de PANU Communication." },
      { property: "og:title", content: "Paramètres de Communication — PANU" },
      { property: "og:description", content: "Réglages des messages et des appels PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CommunicationSettingsPage,
});

type Row = { title: string; hint: string; Icon: LucideIcon; section?: string; to?: "/documents-legaux" | "/regles-communaute" };
/** Les rubriques sans `section` n'ont pas encore de réglage réel : elles sont annoncées, jamais simulées. */
const ROWS: Row[] = [
  { title: "Compte", hint: "Informations du compte et sécurité", Icon: UserRound, section: "compte" },
  { title: "Confidentialité", hint: "Qui peut vous trouver et vous écrire", Icon: Lock, section: "trouver" },
  { title: "Comptes bloqués", hint: "Bloquer ou débloquer un membre", Icon: Lock, section: "blocage" },
  { title: "Statut en ligne", hint: "Afficher ou masquer votre présence", Icon: UserRound, section: "statut-en-ligne" },
  { title: "Notifications", hint: "Alertes, aperçu des messages, appels", Icon: Bell, section: "notifications" },
  { title: "Appels", hint: "Réglages des appels audio", Icon: Phone },
  { title: "Appels vidéo", hint: "Qualité vidéo et caméra", Icon: Video },
  { title: "Discussions", hint: "Apparence et organisation des conversations", Icon: MessageSquareText },
  { title: "Groupes", hint: "Gestion des groupes et permissions", Icon: Users },
  { title: "Stockage et données", hint: "Économie de données et médias", Icon: Database, section: "donnees" },
  { title: "Aide et support", hint: "Documents, signalement, contact", Icon: HelpCircle, to: "/documents-legaux" },
  { title: "À propos", hint: "Règles de la communauté PANU", Icon: Info, to: "/regles-communaute" },
];

function CommunicationSettingsPage() {
  return (
    <AppShell title="Paramètres" subtitle="PANU Communication" headerAction={<Link to="/communication" aria-label="Retour à Communication" className="flex size-9 items-center justify-center rounded-full border border-border"><ArrowLeft className="size-4" /></Link>}>
      <ul className="mx-3 my-3 overflow-hidden rounded-2xl border border-border bg-card">
        {ROWS.map(({ title, hint, Icon, section, to }) => {
          const body = (
            <>
              <span className="flex size-10 items-center justify-center rounded-full bg-electric/12 text-electric"><Icon className="size-5" /></span>
              <span className="min-w-0"><span className="block truncate text-sm font-semibold text-foreground">{title}</span><span className="block truncate text-xs text-muted-foreground">{hint}</span></span>
              {section || to ? <ChevronRight className="size-4 text-muted-foreground" /> : <span className="rounded-full bg-muted px-2 py-0.5 text-[0.6875rem] font-medium text-muted-foreground">Prochaine étape</span>}
            </>
          );
          const layout = "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-3";
          return (
            <li key={title} className="border-b border-border/70 last:border-b-0">
              {to ? <Link to={to} className={`${layout} hover:bg-muted/60`}>{body}</Link> : section ? <Link to="/parametres/$section" params={{ section }} className={`${layout} hover:bg-muted/60`}>{body}</Link> : <div className={`${layout} opacity-70`} aria-disabled="true">{body}</div>}
            </li>
          );
        })}
      </ul>
    </AppShell>
  );
}
