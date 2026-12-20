import { describe, expect, it } from "vitest";

import { cropSource, postsForTab, profileTabsFor } from "./profile-rules";

describe("profileTabsFor", () => {
  it("shows Enregistrés to the owner", () => {
    expect(profileTabsFor(true)).toEqual(["publications", "photos", "reels", "stories", "enregistres"]);
  });
  it("shows visitors Publications, Photos, Reels, Stories and no separate Vidéos tab", () => {
    expect(profileTabsFor(false)).toEqual(["publications", "photos", "reels", "stories"]);
  });
});

describe("postsForTab", () => {
  const posts = [
    { id: "1", kind: "video" },
    { id: "2", kind: "image" },
    { id: "3", kind: "audio" },
  ];
  it("Photos keeps only images", () => {
    expect(postsForTab("photos", posts).map((p) => p.id)).toEqual(["2"]);
  });
  it("Publications keeps everything", () => {
    expect(postsForTab("publications", posts)).toHaveLength(3);
  });
});

describe("Reels", () => {
  it("ne garde que les vidéos de 90 secondes ou moins", () => {
    const posts = [
      { kind: "video", mediaDuration: 30 },
      { kind: "video", mediaDuration: 90 },
      { kind: "video", mediaDuration: 91 },
      { kind: "video", mediaDuration: null },
      { kind: "image", mediaDuration: 5 },
    ];
    expect(postsForTab("reels", posts)).toEqual([posts[0], posts[1]]);
  });
});

describe("cropSource", () => {
  const image = { width: 2000, height: 1000 };
  it("garde le centre de l'image quand rien n'est déplacé", () => {
    const c = cropSource(image, { width: 300, height: 300 }, 1, { x: 0, y: 0 });
    expect([c.sx, c.sy, c.sw, c.sh]).toEqual([500, 0, 1000, 1000]);
  });
  it("ne laisse jamais de vide : le déplacement est ramené au bord de l'image", () => {
    const c = cropSource(image, { width: 300, height: 300 }, 1, { x: 9999, y: 50 });
    expect(c.offset).toEqual({ x: 150, y: 0 });
    expect(c.sx).toBe(0);
  });
  it("le zoom réduit la zone gardée", () => {
    const c = cropSource(image, { width: 300, height: 100 }, 2, { x: 0, y: 0 });
    expect(c.sw).toBeCloseTo(1000);
    expect(c.sh).toBeCloseTo(1000 / 3);
  });
});
