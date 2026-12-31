import { describe, expect, it } from "vitest";

import { availableShareTargets, hashtagsOf, parsePreviewMeta, shareLinkFor, shareMode, startHashtag, VISIBILITY_OPTIONS, type PreviewMeta } from "./publish-preview-rules";

const DEFAULTS: PreviewMeta = { visibility: "public", allowComments: true, allowRemix: true, category: "", share: null };

describe("écran Aperçu", () => {
  it("propose les trois visibilités demandées", () => {
    expect(VISIBILITY_OPTIONS.map((o) => o.id)).toEqual(["public", "followers", "private"]);
    expect(VISIBILITY_OPTIONS.map((o) => o.label)).toEqual(["Tout le monde peut voir cette publication", "Mes abonnés", "Moi uniquement"]);
  });

  it("liste WhatsApp, Facebook, Messenger, TikTok, SMS, Telegram et les autres applications", () => {
    expect(availableShareTargets(true)).toEqual(["whatsapp", "facebook", "messenger", "tiktok", "sms", "telegram", "autres"]);
    expect(availableShareTargets(false)).not.toContain("messenger");
  });

  it("envoie le lien PANU quand l'application ne reçoit pas le fichier, et le fichier pour TikTok ou une vidéo privée", () => {
    expect(shareMode("whatsapp", "public")).toBe("link");
    expect(shareMode("facebook", "followers")).toBe("link");
    expect(shareMode("tiktok", "public")).toBe("file");
    expect(shareMode("whatsapp", "private")).toBe("file");
  });

  it("construit les adresses de partage avec le lien de la publication", () => {
    const url = "https://panu.site/p/abc";
    expect(shareLinkFor("whatsapp", "Mon titre", url, true)).toBe(`https://wa.me/?text=${encodeURIComponent(`Mon titre\n${url}`)}`);
    expect(shareLinkFor("facebook", "", url, true)).toContain(encodeURIComponent(url));
    expect(shareLinkFor("telegram", "", url, true)).toContain("t.me/share/url");
    expect(shareLinkFor("sms", "", url, true)).toMatch(/^sms:\?&body=/);
    expect(shareLinkFor("messenger", "", url, false)).toBeNull();
    expect(shareLinkFor("autres", "", url, true)).toBeNull();
  });

  it("lit les hashtags de la description et prépare un nouveau hashtag", () => {
    expect(hashtagsOf("Fête à #Kinshasa avec #PANU et #panu")).toEqual(["#kinshasa", "#panu"]);
    expect(startHashtag("")).toBe("#");
    expect(startHashtag("Bonjour")).toBe("Bonjour #");
    expect(startHashtag("Bonjour #")).toBe("Bonjour #");
  });

  it("relit les réglages d'un brouillon et garde les valeurs par défaut pour un ancien brouillon", () => {
    expect(parsePreviewMeta(undefined, DEFAULTS)).toEqual(DEFAULTS);
    expect(parsePreviewMeta("pas du json", DEFAULTS)).toEqual(DEFAULTS);
    expect(parsePreviewMeta(JSON.stringify({ visibility: "private", allowComments: false, allowRemix: false, category: "Humour", share: "whatsapp" }), DEFAULTS))
      .toEqual({ visibility: "private", allowComments: false, allowRemix: false, category: "Humour", share: "whatsapp" });
    expect(parsePreviewMeta(JSON.stringify({ visibility: "tous", share: "snapchat" }), DEFAULTS)).toEqual(DEFAULTS);
  });
});
