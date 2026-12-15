import { describe, expect, it } from "vitest";
import { callSummary, conversationPreview, hubMode, hubTab, listTime, matchesHubQuery, sortByActivity } from "./communication-hub-rules";

describe("Écran Communication", () => {
  it("propose quatre onglets et retombe sur Tous", () => {
    expect(hubTab("appels")).toBe("appels");
    expect(hubTab("inconnu")).toBe("tous");
    expect(hubMode("video")).toBe("video");
    expect(hubMode("x")).toBeUndefined();
  });
  it("classe les conversations par activité la plus récente", () => {
    const sorted = sortByActivity([{ id: "a", lastAt: "2026-12-14T10:00:00Z" }, { id: "b", lastAt: null }, { id: "c", lastAt: "2026-12-15T09:00:00Z" }]);
    expect(sorted.map((s) => s.id)).toEqual(["c", "a", "b"]);
  });
  it("affiche l'heure aujourd'hui, Hier la veille, puis la date", () => {
    const now = new Date(2026, 11, 15, 14, 0).getTime();
    expect(listTime(new Date(2026, 11, 15, 9, 5).toISOString(), now)).toBe("09:05");
    expect(listTime(new Date(2026, 11, 14, 23, 50).toISOString(), now)).toBe("Hier");
    expect(listTime(new Date(2026, 11, 2, 8, 0).toISOString(), now)).toBe("02/12");
    expect(listTime(null, now)).toBe("");
  });
  it("résume le dernier message sans rien inventer", () => {
    expect(conversationPreview({ lastBody: null, lastPostId: null, lastSenderId: null, lastAt: null }, "me")).toBe("Commencez la conversation");
    expect(conversationPreview({ lastBody: "Bonjour", lastPostId: null, lastSenderId: "me", lastAt: "x" }, "me")).toBe("Vous : Bonjour");
    expect(conversationPreview({ lastBody: "", lastPostId: "p", lastSenderId: "other", lastAt: "x" }, "me")).toBe("Publication partagée");
  });
  it("signale un appel manqué seulement pour un appel entrant", () => {
    expect(callSummary({ caller_id: "other", status: "missed", kind: "video" }, "me")).toEqual({ outgoing: false, missed: true, label: "Entrant vidéo · Manqué" });
    expect(callSummary({ caller_id: "me", status: "missed", kind: "audio" }, "me").missed).toBe(false);
  });
  it("recherche par nom ou identifiant", () => {
    expect(matchesHubQuery("@mat", "Emmanuel", "matia")).toBe(true);
    expect(matchesHubQuery("zzz", "Emmanuel", "matia")).toBe(false);
    expect(matchesHubQuery("", null)).toBe(true);
  });
});
