import { getCookie, getRequestHeader, setCookie, setResponseHeader } from "@tanstack/react-start/server";

import { deviceLabel, isBot } from "./audience-rules";
import { liveDb, watchHash } from "./live.server";
import { verifiedPublicUser } from "./public-interactions.server";
import { detectTerritory } from "./territory.server";

const COOKIE = "panu-audience";
/** 13 mois : durée maximale d'un identifiant de mesure d'audience. */
const MAX_AGE = 60 * 60 * 24 * 395;

/**
 * Enregistre la visite de l'appelant : un membre par son compte, sinon un identifiant pseudonyme tiré au hasard.
 * Ni adresse IP, ni nom, ni contact : seulement le pays indiqué par le réseau et un résumé de l'appareil.
 */
export async function trackVisit(): Promise<void> {
  setResponseHeader("Cache-Control", "no-store");
  const userAgent = getRequestHeader("user-agent") ?? "";
  if (isBot(userAgent)) return;
  let userId: string | null = null;
  try {
    userId = await verifiedPublicUser();
  } catch {
    userId = null;
  }
  let token = getCookie(COOKIE);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    token = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
    setCookie(COOKIE, token, { httpOnly: true, secure: process.env["NODE_ENV"] === "production", sameSite: "lax", path: "/", maxAge: MAX_AGE });
  }
  const db = await liveDb();
  const { error } = await db.rpc("audience_record_visit", {
    _key_hash: await watchHash(token),
    _user_id: userId as string,
    _country: detectTerritory().countryCode as string,
    _device: deviceLabel(userAgent) as string,
  });
  if (error) console.error("Visite non enregistrée", error.message);
}
