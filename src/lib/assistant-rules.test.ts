import { describe, expect, it } from "vitest";

import { attachmentProblem, conversationTitle, recentTurns } from "./assistant-rules";

describe("Assistant IA", () => {
  it("accepte images et PDF jusqu'à 4 Mo seulement", () => {
    expect(attachmentProblem("image/jpeg", 1000)).toBeNull();
    expect(attachmentProblem("application/pdf", 4 * 1024 * 1024)).toBeNull();
    expect(attachmentProblem("application/pdf", 4 * 1024 * 1024 + 1)).toMatch(/4 Mo/);
    expect(attachmentProblem("video/mp4", 10)).toMatch(/image/);
  });

  it("garde la continuité avec les 20 derniers messages", () => {
    const all = Array.from({ length: 25 }, (_, i) => i);
    expect(recentTurns(all)).toEqual(all.slice(5));
    expect(recentTurns([1, 2])).toEqual([1, 2]);
  });

  it("titre la conversation avec le début de la première question", () => {
    expect(conversationTitle("  Aide-moi\n pour mon TFC ")).toBe("Aide-moi pour mon TFC");
    expect(conversationTitle("a".repeat(80)).length).toBe(58);
    expect(conversationTitle("   ")).toBe("Nouvelle conversation");
  });
});
