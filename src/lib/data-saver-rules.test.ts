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
  it("un réseau lent ou l'économiseur du téléphone n'activent jamais l'économie de données", () => {
    expect(effectiveDataMode("high", false, { effectiveType: "3g" })).toBe("high");
    expect(effectiveDataMode("balanced", false, { effectiveType: "2g" })).toBe("balanced");
    expect(effectiveDataMode("balanced", false, { saveData: true })).toBe("balanced");
    expect(effectiveDataMode("balanced", false, { measuredRtt: 1900 })).toBe("balanced");
  });
  it("l'économie de données choisie par le membre reste active quel que soit le réseau", () => {
    expect(effectiveDataMode("max", false, { type: "wifi", effectiveType: "4g", downlink: 10 })).toBe("max");
    expect(effectiveDataMode("balanced", true, { effectiveType: "4g" })).toBe("max");
    expect(liteReason("max", false)).toBe("choice");
    expect(liteReason("balanced", false)).toBeNull();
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
  it("la vidéo à l'écran se charge, la suivante est préparée, rien en économie de données", () => {
    expect(videoPreload("balanced", true)).toBe("auto");
    expect(videoPreload("balanced", false, true)).toBe("metadata");
    expect(videoPreload("high", false, true)).toBe("auto");
    expect(videoPreload("balanced", false)).toBe("none");
    expect(videoPreload("max", true)).toBe("none");
    expect(videoPreload("max", false, true)).toBe("none");
  });
  it("appareil modeste et latence : seulement des informations", () => {
    expect(isWeakDevice({ memory: 1, cores: 8 })).toBe(true);
    expect(isWeakDevice({ memory: 4, cores: 8 })).toBe(false);
    expect(isWeakDevice({})).toBe(false);
    expect(medianLatency([2000, 1800])).toBeUndefined();
    expect(medianLatency([200, 1900, 2000])).toBe(1900);
  });
  it("qualité élevée seulement en Wi-Fi rapide", () => {
    expect(effectiveDataMode("balanced", false, { type: "wifi", effectiveType: "4g", downlink: 10 })).toBe("high");
    expect(effectiveDataMode("balanced", false, { type: "cellular", effectiveType: "4g", downlink: 10 })).toBe("balanced");
    expect(effectiveDataMode("balanced", false, { type: "wifi", effectiveType: "4g", downlink: 1 })).toBe("balanced");
  });
  it("qualité du réseau", () => {
    expect(networkQuality({ effectiveType: "4g", downlink: 10 }, false)).toBe("offline");
    expect(networkQuality({ effectiveType: "3g" }, true)).toBe("slow");
    expect(networkQuality({ effectiveType: "4g", downlink: 10 }, true)).toBe("fast");
    expect(networkQuality({ effectiveType: "4g", downlink: 2 }, true)).toBe("medium");
    expect(networkQuality(undefined, true)).toBe("unknown");
  });
});
