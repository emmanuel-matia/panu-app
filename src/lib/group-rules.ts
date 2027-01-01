/** Règles des groupes PANU (rôles, permissions, formulaire), miroir des règles appliquées par la base. */
export const GROUP_ROLES = ["owner", "admin", "moderator", "member"] as const;
export type GroupRole = (typeof GROUP_ROLES)[number];
export const GROUP_CAPS = [
  { id: "members", label: "Gérer les membres et les demandes" },
  { id: "roles", label: "Nommer les modérateurs" },
  { id: "settings", label: "Modifier le groupe" },
  { id: "posts", label: "Modérer les publications" },
] as const;
export type GroupCap = (typeof GROUP_CAPS)[number]["id"];
export const GROUP_CATEGORIES = ["Entrepreneuriat", "Créateurs", "Technologie", "Éducation", "Musique", "Sport", "Culture", "Foi", "Santé", "Entraide", "Divertissement", "Autre"] as const;
export const GROUP_NAME_MIN = 3;
export const GROUP_NAME_MAX = 60;
export const GROUP_DESCRIPTION_MAX = 500;
export const GROUP_RULES_MAX = 2000;

const ROLE_LABELS: Record<GroupRole, string> = { owner: "Propriétaire", admin: "Administrateur", moderator: "Modérateur", member: "Membre" };
export function parseGroupRole(value: unknown): GroupRole | null {
  return (GROUP_ROLES as readonly unknown[]).includes(value) ? (value as GroupRole) : null;
}
export function roleLabel(role: GroupRole): string { return ROLE_LABELS[role]; }
export function groupRank(role: GroupRole | null): number {
  return role === "owner" ? 4 : role === "admin" ? 3 : role === "moderator" ? 2 : role === "member" ? 1 : 0;
}

/** Propriétaire : tout. Administrateur : ses permissions accordées. Modérateur : membres et publications. */
export function groupCan(role: GroupRole | null, permissions: readonly string[], cap: GroupCap): boolean {
  if (role === "owner") return true;
  if (role === "admin") return permissions.includes(cap);
  return role === "moderator" && (cap === "members" || cap === "posts");
}

/** On ne retire qu'un membre de rang strictement inférieur au sien. */
export function canRemoveMember(actor: GroupRole | null, permissions: readonly string[], target: GroupRole): boolean {
  return groupCan(actor, permissions, "members") && groupRank(target) < groupRank(actor);
}

/**
 * Rôles qu'une personne peut donner à un membre : le propriétaire nomme administrateurs et modérateurs ;
 * un administrateur autorisé ne fait que nommer ou retirer des modérateurs ; personne ne donne « propriétaire » ici.
 */
export function assignableRoles(actor: GroupRole | null, permissions: readonly string[], target: GroupRole): GroupRole[] {
  if (target === "owner") return [];
  if (actor === "owner") return ["admin", "moderator", "member"];
  if (groupCan(actor, permissions, "roles") && (target === "member" || target === "moderator")) return ["moderator", "member"];
  return [];
}

export function groupFormProblem(form: { name: string; description: string; rules: string }): string | null {
  const name = form.name.trim();
  if (name.length < GROUP_NAME_MIN) return `Le nom du groupe compte au moins ${GROUP_NAME_MIN} caractères.`;
  if (name.length > GROUP_NAME_MAX) return `Le nom du groupe ne dépasse pas ${GROUP_NAME_MAX} caractères.`;
  if (form.description.trim().length > GROUP_DESCRIPTION_MAX) return `La description ne dépasse pas ${GROUP_DESCRIPTION_MAX} caractères.`;
  return form.rules.trim().length > GROUP_RULES_MAX ? `Les règles ne dépassent pas ${GROUP_RULES_MAX} caractères.` : null;
}

export type JoinState = "owner" | "member" | "requested" | "invited" | "none";
export function joinState(role: GroupRole | null, pending: string | null): JoinState {
  if (role === "owner") return "owner";
  if (role) return "member";
  return pending === "invite" ? "invited" : pending === "request" ? "requested" : "none";
}
export function joinLabel(state: JoinState, joinMode: string): string {
  if (state === "invited") return "Accepter l'invitation";
  if (state === "requested") return "Demande envoyée";
  return joinMode === "approval" ? "Demander à rejoindre" : "Rejoindre";
}

/** Le transfert de propriété exige de retaper le nom du groupe. */
export function transferNameMatches(typed: string, name: string): boolean {
  return typed.trim().toLowerCase() === name.trim().toLowerCase() && name.trim().length > 0;
}

export function membersLabel(count: number): string {
  return `${count} membre${count > 1 ? "s" : ""}`;
}

/** Publier, inviter, rejoindre : seulement dans un groupe actif. Publier exige d'en être membre. */
export function canPostInGroup(role: GroupRole | null, disabled: boolean): boolean {
  return role !== null && !disabled;
}

/** Seul le propriétaire désactive, réactive ou supprime ; il ne réactive pas un groupe désactivé par PANU. */
export function ownerCanReactivate(role: GroupRole | null, disabled: boolean, byStaff: boolean): boolean {
  return role === "owner" && disabled && !byStaff;
}

export type GroupTab = "fil" | "apropos" | "membres" | "demandes" | "reglages";
/** Onglets de l'espace du groupe selon les droits réels de la personne. */
export function groupTabs(role: GroupRole | null, permissions: readonly string[], canView: boolean): GroupTab[] {
  if (!canView && role === null) return ["apropos"];
  const tabs: GroupTab[] = ["fil", "apropos", "membres"];
  if (groupCan(role, permissions, "members")) tabs.push("demandes");
  if (role === "owner" || groupCan(role, permissions, "settings")) tabs.push("reglages");
  return tabs;
}
