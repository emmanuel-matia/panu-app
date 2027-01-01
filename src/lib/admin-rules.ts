/** Règles de l'espace d'administration (sans dépendance navigateur/serveur). */

export type StaffRole = "founder" | "admin";

export const REPORT_REASONS = [
  { value: "spam", label: "Spam ou arnaque" },
  { value: "harcelement", label: "Harcèlement ou haine" },
  { value: "contenu_sexuel", label: "Contenu sexuel" },
  { value: "violence", label: "Violence" },
  { value: "desinformation", label: "Désinformation" },
  { value: "autre", label: "Autre" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["value"];

export const REPORT_DETAILS_MAX = 500;

export function reasonLabel(value: string): string {
  return REPORT_REASONS.find((r) => r.value === value)?.label ?? value;
}

export function parseStaffRole(value: unknown): StaffRole | null {
  return value === "founder" || value === "admin" ? value : null;
}

/** Permissions qu'un administrateur peut recevoir du fondateur. Jamais de finances ici. */
export const ADMIN_PERMISSIONS = [
  { value: "content_view", label: "Voir toutes les vidéos et publications" },
  { value: "content_hide", label: "Masquer ou restaurer un contenu" },
  { value: "content_delete", label: "Supprimer définitivement un contenu" },
  { value: "comments_manage", label: "Gérer les commentaires" },
  { value: "reports_review", label: "Examiner les signalements" },
  { value: "users_view", label: "Consulter les profils utilisateurs" },
  { value: "users_suspend", label: "Suspendre ou réactiver un compte" },
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number]["value"];

export function parsePermissions(value: unknown): AdminPermission[] {
  if (!Array.isArray(value)) return [];
  return ADMIN_PERMISSIONS.map((p) => p.value).filter((p) => value.includes(p));
}

/** Statuts d'un compte, calculés par la base à partir de l'état réel du compte et de sa certification. */
export const ACCOUNT_STATUSES = [
  { value: "verification_needed", label: "Vérification nécessaire" },
  { value: "pending", label: "En attente" },
  { value: "validated", label: "Validé" },
  { value: "rejected", label: "Refusé" },
  { value: "suspended", label: "Suspendu" },
] as const;

export function accountStatusLabel(value: string): string {
  return ACCOUNT_STATUSES.find((s) => s.value === value)?.label ?? value;
}

/** Rubriques de l'espace d'administration. */
export type AdminTab =
  | "apercu" | "audience" | "utilisateurs" | "certifications" | "administrateurs"
  | "videos" | "groupes" | "commentaires" | "signalements" | "suppressions"
  | "cadeaux" | "coins" | "passerelle" | "tresorerie" | "paiements" | "abonnements"
  | "market" | "ia" | "assistant" | "integrite" | "notifications" | "modeles" | "partage" | "journal";

/** Qui ouvre une rubrique : le fondateur seul, toute l'équipe, ou une permission précise. */
type TabAccess = "founder" | "staff" | AdminPermission;

export const ADMIN_GROUPS: { title: string; tabs: { id: AdminTab; label: string; access: TabAccess }[] }[] = [
  { title: "Tableau de bord", tabs: [
    { id: "apercu", label: "Vue générale", access: "staff" },
    { id: "audience", label: "Audience et fréquentation", access: "founder" },
  ] },
  { title: "Gestion des utilisateurs", tabs: [
    { id: "utilisateurs", label: "Tous les comptes", access: "users_view" },
    { id: "certifications", label: "Validation des comptes et pays", access: "founder" },
    { id: "administrateurs", label: "Rôles et permissions", access: "founder" },
  ] },
  { title: "Gestion des contenus", tabs: [
    { id: "videos", label: "Vidéos et publications", access: "content_view" },
    { id: "groupes", label: "Groupes", access: "content_view" },
    { id: "commentaires", label: "Commentaires", access: "comments_manage" },
    { id: "signalements", label: "Signalements", access: "reports_review" },
    { id: "suppressions", label: "Suppressions et masquages", access: "content_view" },
  ] },
  { title: "Cadeaux et Coins", tabs: [
    { id: "cadeaux", label: "Cadeaux", access: "founder" },
    { id: "coins", label: "Gestion des Coins", access: "founder" },
  ] },
  { title: "Monétisation", tabs: [
    { id: "passerelle", label: "Paiements · Test / Production", access: "founder" },
    { id: "tresorerie", label: "Trésorerie et revenus PANU", access: "founder" },
    { id: "paiements", label: "Revenus et retraits", access: "founder" },
    { id: "abonnements", label: "Offres des comptes", access: "founder" },
  ] },
  { title: "PANU Market", tabs: [{ id: "market", label: "Boutiques, produits et commandes", access: "content_hide" }] },
  { title: "Paramètres système", tabs: [
    { id: "assistant", label: "PANU Assistant IA", access: "founder" },
    { id: "ia", label: "Fournisseurs IA", access: "founder" },
    { id: "integrite", label: "Sécurité Android", access: "founder" },
    { id: "notifications", label: "Notifications", access: "staff" },
    { id: "modeles", label: "Modèles IA", access: "staff" },
    { id: "partage", label: "Partage", access: "staff" },
  ] },
  { title: "Rapports", tabs: [{ id: "journal", label: "Historique des actions", access: "founder" }] },
];

export const ADMIN_TABS: AdminTab[] = ADMIN_GROUPS.flatMap((g) => g.tabs.map((t) => t.id));

/** Rubriques visibles. La base revérifie chaque droit : ceci ne sert qu'à l'affichage. */
export function tabsFor(role: StaffRole, permissions: readonly AdminPermission[]): AdminTab[] {
  return ADMIN_GROUPS.flatMap((g) => g.tabs)
    .filter((t) => role === "founder" || t.access === "staff" || (t.access !== "founder" && permissions.includes(t.access)))
    .map((t) => t.id);
}

export function tabLabel(tab: AdminTab): string {
  return ADMIN_GROUPS.flatMap((g) => g.tabs).find((t) => t.id === tab)?.label ?? tab;
}

export function canManageAdmins(role: StaffRole | null): boolean {
  return role === "founder";
}

export const AUDIT_LABELS: Record<string, string> = {
  admin_granted: "Rôle administrateur accordé",
  ai_provider_set: "Fournisseur IA activé ou désactivé",
  ai_route_set: "Priorité des fournisseurs IA modifiée",
  assistant_settings_set: "Réglages de PANU Assistant IA modifiés",
  admin_revoked: "Rôle administrateur retiré",
  plan_changed: "Offre modifiée",
  post_removed: "Publication supprimée",
  post_hidden: "Publication masquée",
  post_restored: "Publication restaurée",
  group_disabled: "Groupe désactivé",
  group_restored: "Groupe réactivé",
  comment_removed: "Commentaire supprimé",
  user_suspended: "Compte suspendu",
  user_reactivated: "Compte réactivé",
  permissions_changed: "Permissions d'un administrateur modifiées",
  report_resolved: "Signalement traité",
  gift_catalogue_config: "Catalogue des cadeaux modifié",
  gift_revenue_config: "Partage des revenus des cadeaux modifié",
  live_stopped: "Direct arrêté par la modération",
  report_dismissed: "Signalement rejeté",
  moderation_confirmed: "Alerte de modération confirmée",
  moderation_dismissed: "Alerte de modération rejetée",
  template_saved: "Modèle IA enregistré",
  share_settings_updated: "Paramètres de partage modifiés",
  template_published: "Modèle IA publié",
  template_unpublished: "Modèle IA désactivé",
};

export function auditLabel(action: string): string {
  return AUDIT_LABELS[action] ?? action;
}
