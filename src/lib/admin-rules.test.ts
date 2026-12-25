import { describe, expect, it } from "vitest";

import { accountStatusLabel, ADMIN_PERMISSIONS, auditLabel, canManageAdmins, parsePermissions, parseStaffRole, tabsFor } from "./admin-rules";

describe("rôles de l'espace d'administration", () => {
  it("seul le fondateur gère les administrateurs", () => {
    expect(canManageAdmins("founder")).toBe(true);
    expect(canManageAdmins("admin")).toBe(false);
    expect(canManageAdmins(null)).toBe(false);
  });

  it("un administrateur sans permission n'ouvre aucune rubrique de contenu ni de comptes", () => {
    expect(tabsFor("admin", [])).toEqual(["apercu", "notifications", "modeles", "partage"]);
  });

  it("un administrateur n'ouvre que les rubriques de ses permissions", () => {
    const tabs = tabsFor("admin", ["content_view", "reports_review"]);
    expect(tabs).toEqual(expect.arrayContaining(["videos", "suppressions", "signalements"]));
    expect(tabs).not.toContain("commentaires");
    expect(tabs).not.toContain("utilisateurs");
  });

  it("aucune permission, même toutes réunies, n'ouvre les finances ni les rôles", () => {
    const tabs = tabsFor("admin", ADMIN_PERMISSIONS.map((p) => p.value));
    for (const reserved of ["cadeaux", "coins", "paiements", "abonnements", "certifications", "administrateurs", "journal", "ia", "assistant"] as const) {
      expect(tabs).not.toContain(reserved);
    }
  });

  it("le fondateur ouvre toutes les rubriques", () => {
    expect(tabsFor("founder", [])).toEqual(expect.arrayContaining(["coins", "cadeaux", "paiements", "administrateurs", "journal", "videos"]));
  });

  it("la suspension d'un compte est une permission à part, jamais incluse dans la consultation", () => {
    expect(parsePermissions(["users_view"])).not.toContain("users_suspend");
    expect(parsePermissions(["users_suspend"])).toEqual(["users_suspend"]);
  });

  it("nomme les statuts de compte", () => {
    expect(accountStatusLabel("suspended")).toBe("Suspendu");
    expect(accountStatusLabel("verification_needed")).toBe("Vérification nécessaire");
    expect(accountStatusLabel("pending")).toBe("En attente");
  });

  it("ignore une permission inconnue", () => {
    expect(parsePermissions(["content_view", "coins_grant", 3])).toEqual(["content_view"]);
    expect(parsePermissions(null)).toEqual([]);
  });

  it("un rôle inconnu n'ouvre rien", () => {
    expect(parseStaffRole("user")).toBeNull();
    expect(parseStaffRole(null)).toBeNull();
    expect(parseStaffRole("admin")).toBe("admin");
  });

  it("nomme les actions du journal", () => {
    expect(auditLabel("post_removed")).toBe("Publication supprimée");
  });
});
