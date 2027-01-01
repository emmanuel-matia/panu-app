import { describe, expect, it } from "vitest";
import { HOME_DESTINATIONS, featuredSport } from "./home-interface-rules";
import type { FeedPost } from "./posts.functions";

const post = (id: string, title: string, category: string): FeedPost => ({
  id, title, category, kind: "image", caption: null, authorId: "author", authorUsername: "author",
  authorDisplayName: "Author", authorAvatarUrl: null, authorLocation: null, authorVerified: false, mediaPath: "author/photo",
  mediaUrl: null, coverPath: null, coverUrl: null, mediaDuration: null, trimStart: 0, trimEnd: null,
  volume: 1, overlayText: null, source: "upload", allowRemix: false, remixOf: null,
  remixOfUsername: null, remixOfTitle: null, createdAt: "2026-12-02", likesCount: 0, commentsCount: 0,
  sharesCount: 0, viewsCount: 0, uniqueViewersCount: 0, savesCount: 0, likedByMe: false, savedByMe: false, score: 0, premiumOnly: false, locked: false,
});

describe("official home rules", () => {
  it("keeps exactly six existing destinations in the requested order", () => {
    expect(HOME_DESTINATIONS.map((item) => item.to)).toEqual(["/", "/decouvrir", "/modeles", "/creer/publier", "/live", "/profil"]);
  });
  it("never fabricates a sports publication", () => {
    expect(featuredSport([])).toBeNull();
    expect(featuredSport([post("other", "FC Barcelona", "Business")])).toBeNull();
  });
  it("prefers a real Barcelona sports publication", () => {
    expect(featuredSport([post("first", "Football", "Sport"), post("club", "FC Barcelona", "Sport")])?.id).toBe("club");
  });
});