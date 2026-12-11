import { recordTerritory } from "./verification.functions";

const PENDING = "panu:pending-country";
const DONE = "panu:territory-synced";
export function savePendingCountry(code: string) { try { localStorage.setItem(PENDING, code); } catch { /* stockage indisponible */ } }

/** Asks the server to record the detected territory, once per browser session and account. Never blocks sign-in. */
export async function syncTerritory(userId: string, metadataCountry: unknown): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    if (sessionStorage.getItem(DONE) === userId) return false;
    const declared = localStorage.getItem(PENDING) ?? (typeof metadataCountry === "string" ? metadataCountry : "");
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    await recordTerritory({ data: { timezone, declaredCountry: /^[A-Za-z]{2}$/.test(declared) ? declared : "" } });
    sessionStorage.setItem(DONE, userId);
    localStorage.removeItem(PENDING);
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}
