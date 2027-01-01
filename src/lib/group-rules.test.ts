import { describe, expect, it } from "vitest";
import { assignableRoles, canRemoveMember, groupCan, groupFormProblem, joinLabel, joinState, transferNameMatches } from "./group-rules";

describe("groupes PANU", () => {
  it("le propriétaire contrôle tout, un administrateur seulement ses permissions accordées", () => {
    expect(groupCan("owner", [], "settings")).toBe(true);
    expect(groupCan("admin", ["members"], "members")).toBe(true);
    expect(groupCan("admin", ["members"], "settings")).toBe(false);
    expect(groupCan("admin", ["members"], "roles")).toBe(false);
  });

  it("un modérateur modère les membres et les publications, un membre ne gère rien", () => {
    expect(groupCan("moderator", [], "members")).toBe(true);
    expect(groupCan("moderator", [], "posts")).toBe(true);
    expect(groupCan("moderator", [], "settings")).toBe(false);
    expect(groupCan("member", ["members", "posts"], "posts")).toBe(false);
    expect(groupCan(null, [], "members")).toBe(false);
  });

  it("aucun administrateur ne peut donner ou prendre le rôle de propriétaire", () => {
    expect(assignableRoles("owner", [], "member")).toEqual(["admin", "moderator", "member"]);
    expect(assignableRoles("owner", [], "owner")).toEqual([]);
    expect(assignableRoles("admin", ["members", "roles", "settings", "posts"], "member")).toEqual(["moderator", "member"]);
    expect(assignableRoles("admin", ["roles"], "admin")).toEqual([]);
    expect(assignableRoles("admin", ["members"], "member")).toEqual([]);
    expect(assignableRoles("moderator", [], "member")).toEqual([]);
  });

  it("on ne retire qu'un membre de rang inférieur, jamais le propriétaire", () => {
    expect(canRemoveMember("owner", [], "admin")).toBe(true);
    expect(canRemoveMember("admin", ["members"], "owner")).toBe(false);
    expect(canRemoveMember("admin", ["members"], "admin")).toBe(false);
    expect(canRemoveMember("admin", ["posts"], "member")).toBe(false);
    expect(canRemoveMember("moderator", [], "member")).toBe(true);
    expect(canRemoveMember("moderator", [], "admin")).toBe(false);
  });

  it("le transfert de propriété exige le nom exact du groupe", () => {
    expect(transferNameMatches(" Mon Groupe ", "mon groupe")).toBe(true);
    expect(transferNameMatches("Mon", "Mon Groupe")).toBe(false);
    expect(transferNameMatches("", "")).toBe(false);
  });

  it("le bouton d'adhésion suit le type d'adhésion et l'état de la personne", () => {
    expect(joinLabel(joinState(null, null), "open")).toBe("Rejoindre");
    expect(joinLabel(joinState(null, null), "approval")).toBe("Demander à rejoindre");
    expect(joinLabel(joinState(null, "request"), "approval")).toBe("Demande envoyée");
    expect(joinLabel(joinState(null, "invite"), "approval")).toBe("Accepter l'invitation");
    expect(joinState("owner", null)).toBe("owner");
    expect(joinState("moderator", null)).toBe("member");
  });

  it("le nom du groupe compte de 3 à 60 caractères", () => {
    expect(groupFormProblem({ name: "ab", description: "", rules: "" })).not.toBeNull();
    expect(groupFormProblem({ name: "Entrepreneurs de Kinshasa", description: "", rules: "" })).toBeNull();
    expect(groupFormProblem({ name: "x".repeat(61), description: "", rules: "" })).not.toBeNull();
    expect(groupFormProblem({ name: "Groupe", description: "x".repeat(501), rules: "" })).not.toBeNull();
  });
});

import { canPostInGroup, groupTabs, ownerCanReactivate } from "./group-rules";
import { publishOptionsFor } from "./publish-rules";

describe("groupes actifs, désactivés et onglets", () => {
  it("seul un membre publie, et jamais dans un groupe désactivé", () => {
    expect(canPostInGroup("member", false)).toBe(true);
    expect(canPostInGroup(null, false)).toBe(false);
    expect(canPostInGroup("owner", true)).toBe(false);
  });
  it("le propriétaire réactive son groupe, sauf s'il a été désactivé par PANU", () => {
    expect(ownerCanReactivate("owner", true, false)).toBe(true);
    expect(ownerCanReactivate("owner", true, true)).toBe(false);
    expect(ownerCanReactivate("admin", true, false)).toBe(false);
  });
  it("les onglets de gestion suivent les permissions", () => {
    expect(groupTabs(null, [], false)).toEqual(["apropos"]);
    expect(groupTabs("member", [], true)).toEqual(["fil", "apropos", "membres"]);
    expect(groupTabs("moderator", [], true)).toEqual(["fil", "apropos", "membres", "demandes"]);
    expect(groupTabs("admin", ["settings"], true)).toEqual(["fil", "apropos", "membres", "reglages"]);
    expect(groupTabs("owner", [], true)).toEqual(["fil", "apropos", "membres", "demandes", "reglages"]);
  });
  it("dans un groupe, ni programmation ni alerte des abonnés", () => {
    const options = publishOptionsFor("texte", "standard", "public", true);
    expect(options).not.toContain("schedule");
    expect(options).not.toContain("notify");
    expect(publishOptionsFor("texte", "standard", "public")).toContain("schedule");
  });
});
