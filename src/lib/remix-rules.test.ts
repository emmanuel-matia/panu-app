import { describe, expect, it } from "vitest";
import { nextExclusions } from "./feed-exclusions";
import { remixAttribution, remixLayout, remixRecorderMime, remixSourceSegment } from "./remix-rules";

describe("règles du remix vidéo", () => {
  it("composition et audio sont côte à côte, collab est empilé et fond vert superpose", () => {
    expect(remixLayout("composition")).toBe("side");
    expect(remixLayout("audio")).toBe("side");
    expect(remixLayout("collab")).toBe("stack");
    expect(remixLayout("fond-vert")).toBe("green");
  });

  it("borne la coupe à la vraie durée et refuse moins d'une demi-seconde", () => {
    expect(remixSourceSegment(12, -2, 8)).toEqual({ start: 0, end: 8 });
    expect(remixSourceSegment(12, 4, 4.2)).toBeNull();
    expect(remixSourceSegment(0, 0, 1)).toBeNull();
  });

  it("conserve l'attribution du créateur source", () => {
    expect(remixAttribution("@matia")).toBe("Remix de @matia");
  });

  it("choisit seulement un format réellement pris en charge", () => {
    expect(remixRecorderMime(["video/mp4", "video/webm"], (mime) => mime === "video/webm")).toBe("video/webm");
    expect(remixRecorderMime(["video/mp4"], () => false)).toBeNull();
  });
});

describe("pas intéressé", () => {
  it("masque une seule fois et conserve les 200 choix les plus récents", () => {
    expect(nextExclusions(["b", "a"], "a")).toEqual(["a", "b"]);
    expect(nextExclusions(["b", "a"], "c", 2)).toEqual(["c", "b"]);
  });
});
