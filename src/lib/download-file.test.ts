import { describe, expect, it } from "vitest";

import { folderLabel, saveMime } from "./download-file";

describe("enregistrement dans le téléphone", () => {
  it("nomme le dossier PANU comme le téléphone l'affiche", () => {
    expect(folderLabel("Movies/PANU")).toBe("Films › PANU");
    expect(folderLabel("Pictures/PANU")).toBe("Images › PANU");
    expect(folderLabel("Download/PANU")).toBe("Téléchargements › PANU");
  });
  it("retire les paramètres du type et le déduit du nom quand il manque", () => {
    expect(saveMime("live.webm", "video/webm;codecs=vp8,opus")).toBe("video/webm");
    expect(saveMime("panu-mes-donnees.json", "")).toBe("application/json");
    expect(saveMime("clip.mp4", "application/octet-stream")).toBe("video/mp4");
    expect(saveMime("fichier.xyz", "")).toBe("application/octet-stream");
  });
});
