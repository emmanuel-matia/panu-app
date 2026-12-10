import { afterEach, describe, expect, it, vi } from "vitest";

import { shareLink } from "./share-link";

const publication = { url: "https://panu.site/p/123", title: "Publication — PANU" };

afterEach(() => vi.unstubAllGlobals());

describe("partage des publications", () => {
  it("ouvre le partage natif avec le lien de la publication", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share });
    expect(await shareLink(publication)).toBe("native");
    expect(share).toHaveBeenCalledWith(publication);
  });

  it("copie le lien lorsque le partage natif n'est pas disponible", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await shareLink(publication)).toBe("copied");
    expect(writeText).toHaveBeenCalledWith(publication.url);
  });

  it("ne copie pas le lien lorsque l'utilisateur annule le partage", async () => {
    const writeText = vi.fn();
    vi.stubGlobal("navigator", { share: vi.fn().mockRejectedValue(Object.assign(new Error("Annulé"), { name: "AbortError" })), clipboard: { writeText } });
    expect(await shareLink(publication)).toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("signale un échec lorsque ni le partage ni la copie ne fonctionnent", async () => {
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("document", { createElement: () => { throw new Error("Copie indisponible"); } });
    expect(await shareLink(publication)).toBe("failed");
  });
});