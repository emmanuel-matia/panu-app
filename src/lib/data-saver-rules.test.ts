import { describe, expect, it } from "vitest";

import {
  autoplayAllowed,
  effectiveDataMode,
  heavyUploadBlocked,
  isWeakDevice,
  liteReason,
  medianLatency,
  networkQuality,
  uploadImageTarget,
  videoPreload,
} from "./data-saver-rules";
import { parsePrefs } from "./prefs";

describe("économie de données", () => {
  it("équilibrée par défaut", () => {
    expect(parsePrefs({}).data_mode).toBe("balanced");
    expect(parsePrefs({ data_mode: "n'importe" }).data_mode).toBe("balanced");
  });
  it("une connexion 2G/3G ou l'économiseur Android impose l'économie maximale", () => {
    expect(effectiveDataMode("high", false, { effectiveType: "3g" })).toBe("max");
    expect(effectiveDataMode("balanced", false, { saveData: true })).toBe("max");
    expect(effectiveDataMode("high", false, { effectiveType: "4g" })).toBe("high");
  });
  it("pas de lecture automatique en économie maximale", () => {
    expect(autoplayAllowed("max", false, { type: "wifi" })).toBe(false);
    expect(autoplayAllowed("balanced", false, undefined)).toBe(true);
  });
  it("Wi-Fi uniquement bloque la lecture auto et les envois lourds en données mobiles", () => {
    expect(autoplayAllowed("balanced", true, { type: "cellular" })).toBe(false);
    expect(heavyUploadBlocked(true, { type: "cellular" })).toBe(true);
    expect(heavyUploadBlocked(true, { type: "wifi" })).toBe(false);
  });
  it("seule la vidéo à l'écran se précharge, jamais en économie maximale", () => {
    expect(videoPreload("balanced", false)).toBe("none");
    expect(videoPreload("balanced", true)).toBe("metadata");
    expect(videoPreload("max", true)).toBe("none");
  });
  it("photos réduites à 1080 px en économie maximale", () => {
    expect(uploadImageTarget("max").maxSide).toBe(1080);
  });
  it("Mode PANU Lite automatique en 2G/3G, avec l'économiseur de données ou sur un appareil modeste", () => {
    expect(liteReason("balanced", false, { effectiveType: "2g" }, false)).toBe("slow");
    expect(liteReason("high", false, { effectiveType: "4g", saveData: true }, false)).toBe("saver");
    expect(liteReason("balanced", false, { effectiveType: "4g" }, true)).toBe("device");
    expect(liteReason("max", false, { effectiveType: "4g" }, false)).toBe("choice");
    expect(liteReason("balanced", false, { effectiveType: "4g" }, false)).toBeNull();
    expect(effectiveDataMode("high", false, { effectiveType: "4g" }, true)).toBe("max");
    expect(isWeakDevice({ memory: 1, cores: 8 })).toBe(true);
    expect(isWeakDevice({ memory: 4, cores: 8 })).toBe(false);
    expect(isWeakDevice({})).toBe(false);
  });
  it("sans annonce du navigateur, une latence mesurée élevée compte comme une connexion lente", () => {
    expect(medianLatency([2000, 1800])).toBeUndefined();
    expect(medianLatency([200, 1900, 2000])).toBe(1900);
    expect(effectiveDataMode("balanced", false, { measuredRtt: 1900 })).toBe("max");
    expect(effectiveDataMode("balanced", false, { measuredRtt: 400 })).toBe("balanced");
    // Le type annoncé par le navigateur l'emporte sur la mesure.
    expect(effectiveDataMode("balanced", false, { effectiveType: "4g", measuredRtt: 1900 })).toBe("balanced");
  });
  it("haute performance seulement en Wi-Fi rapide, jamais contre le choix d'économie maximale", () => {
    expect(effectiveDataMode("balanced", false, { type: "wifi", effectiveType: "4g", downlink: 10 })).toBe("high");
    expect(effectiveDataMode("balanced", false, { type: "cellular", effectiveType: "4g", downlink: 10 })).toBe("balanced");
    expect(effectiveDataMode("balanced", false, { type: "wifi", effectiveType: "4g", downlink: 1 })).toBe("balanced");
    expect(effectiveDataMode("max", false, { type: "wifi", effectiveType: "4g", downlink: 10 })).toBe("max");
  });
  it("qualité du réseau", () => {
    expect(networkQuality({ effectiveType: "4g", downlink: 10 }, false)).toBe("offline");
    expect(networkQuality({ effectiveType: "3g" }, true)).toBe("slow");
    expect(networkQuality({ effectiveType: "4g", downlink: 10 }, true)).toBe("fast");
    expect(networkQuality({ effectiveType: "4g", downlink: 2 }, true)).toBe("medium");
    expect(networkQuality(undefined, true)).toBe("unknown");
  });
});
