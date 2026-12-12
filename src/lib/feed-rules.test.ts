import { describe, expect, it } from "vitest";

import { dedupeById, feedHasMore, mixFeedLists, videoFit } from "./feed-rules";

const p = (...ids: string[]) => ids.map((id) => ({ id }));

describe("fil vidéo continu", () => {
  it("mélange comptes suivis, populaires et récentes à tour de rôle", () => {
    expect(mixFeedLists([p("s1", "s2"), p("t1", "t2"), p("r1", "r2")]).map((x) => x.id)).toEqual(["s1", "t1", "r1", "s2", "t2", "r2"]);
  });
  it("ne montre jamais deux fois la même vidéo dans une séquence", () => {
    expect(mixFeedLists([p("a", "b"), p("b", "a"), p("a", "c")]).map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(mixFeedLists([p("a", "b")], ["a"]).map((x) => x.id)).toEqual(["b"]);
    expect(dedupeById(p("a", "b", "a", "c", "b")).map((x) => x.id)).toEqual(["a", "b", "c"]);
  });
  it("une page incomplète termine le chargement progressif", () => {
    expect(feedHasMore(10, 10)).toBe(true);
    expect(feedHasMore(4, 10)).toBe(false);
  });
});

describe("remplissage du lecteur", () => {
  it("une vidéo verticale 9:16 occupe tout le lecteur", () => {
    expect(videoFit(9 / 16, false)).toBe("cover");
  });
  it("une vidéo horizontale 16:9 est montrée en entier, sans recadrage", () => {
    expect(videoFit(16 / 9, false)).toBe("contain");
    expect(videoFit(1, false)).toBe("contain");
  });
  it("une rediffusion LIVE occupe toujours tout le lecteur", () => {
    expect(videoFit(1.9, true)).toBe("cover");
    expect(videoFit(null, true)).toBe("cover");
  });
});
