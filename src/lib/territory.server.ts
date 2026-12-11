import { getRequest } from "@tanstack/react-start/server";
import { findCountry } from "./countries";

export type DetectedTerritory = { countryCode: string | null; countryName: string | null; dialCode: string | null; region: string | null; network: string | null; timezone: string | null };
const clean = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** Reads what the hosting network reports about the caller. The IP address itself is never read or stored. */
export function detectTerritory(): DetectedTerritory {
  const request = getRequest();
  const cf = (request as unknown as { cf?: Record<string, unknown> }).cf ?? {};
  const header = (name: string) => request.headers.get(name);
  const country = findCountry(clean(cf["country"], 2) ?? header("cf-ipcountry") ?? header("x-vercel-ip-country") ?? header("cloudfront-viewer-country"));
  const region = [clean(cf["city"], 80) ?? clean(header("cf-ipcity"), 80), clean(cf["region"], 80) ?? clean(header("cf-region"), 80)].filter(Boolean).join(", ");
  return {
    countryCode: country?.code ?? null, countryName: country?.name ?? null, dialCode: country?.dial ?? null,
    region: region || null, network: clean(cf["asOrganization"], 120), timezone: clean(cf["timezone"], 64) ?? clean(header("cf-timezone"), 64),
  };
}
