import { z } from "zod";

export const PAWAPAY_CALLBACK_URL = "https://panu.site/api/public/payments/pawapay";
export const PAWAPAY_PUBLIC_KEYS_URLS = {
  production: "https://api.pawapay.io/v2/public-key/http",
  sandbox: "https://api.sandbox.pawapay.io/v2/public-key/http",
} as const;

const MAX_BODY_BYTES = 64 * 1024;
const eventSchema = z.object({
  depositId: z.string().max(64).optional(),
  payoutId: z.string().max(64).optional(),
  refundId: z.string().max(64).optional(),
  remittanceId: z.string().max(64).optional(),
  paymentId: z.string().max(64).optional(),
  status: z.string().max(64).optional(),
}).passthrough();

type PawaPayEvent = z.infer<typeof eventSchema>;

type ReceiveOptions = {
  callbackUrl?: string;
  publicKeysUrl?: string;
  publicKeys?: ReadonlyMap<string, string>;
  now?: number;
};

const publicKeysSchema = z.array(z.object({
  id: z.string().min(1).max(255),
  key: z.string().regex(/^-----BEGIN PUBLIC KEY-----[\s\S]+-----END PUBLIC KEY-----\s*$/),
})).min(1).max(20);

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** WebCrypto expects the raw R || S form; pawaPay signs with DER-encoded ECDSA. */
function derEcdsaToRaw(der: Uint8Array): Uint8Array<ArrayBuffer> {
  let offset = 0;
  const byte = (expected?: number): number => {
    const value = der[offset++];
    if (value === undefined || (expected !== undefined && value !== expected)) throw new Error("Invalid DER signature");
    return value;
  };
  const length = (): number => {
    const first = byte();
    if (first < 128) return first;
    const count = first & 127;
    if (count === 0 || count > 2) throw new Error("Invalid DER length");
    let value = 0;
    for (let index = 0; index < count; index += 1) value = (value << 8) | byte();
    return value;
  };
  const integer = (): Uint8Array => {
    byte(0x02);
    const size = length();
    if (size < 1 || offset + size > der.length) throw new Error("Invalid DER integer");
    let value = der.slice(offset, offset + size);
    offset += size;
    while (value.length > 1 && value[0] === 0) value = value.slice(1);
    if (value.length > 32) throw new Error("Invalid ECDSA integer");
    return value;
  };

  byte(0x30);
  const sequenceLength = length();
  if (sequenceLength !== der.length - offset) throw new Error("Invalid DER sequence");
  const r = integer();
  const s = integer();
  if (offset !== der.length) throw new Error("Unexpected DER data");
  const raw = new Uint8Array(64);
  raw.set(r, 32 - r.length);
  raw.set(s, 64 - s.length);
  return raw;
}

export async function verifyPawaPayCallback(input: {
  method: string;
  callbackUrl: string;
  headers: Headers;
  rawBody: Uint8Array<ArrayBuffer>;
  publicKeys: ReadonlyMap<string, string>;
  now?: number;
}): Promise<boolean> {
  try {
    const digestHeader = input.headers.get("content-digest") ?? "";
    const digest = /^sha-512=:([A-Za-z0-9+/=]+):$/.exec(digestHeader)?.[1];
    if (!digest) return false;
    const actualDigest = bytesToBase64(new Uint8Array(await crypto.subtle.digest("SHA-512", input.rawBody)));
    if (digest !== actualDigest) return false;

    const signatureInput = input.headers.get("signature-input") ?? "";
    const signatureHeader = input.headers.get("signature") ?? "";
    const signatureInputMatch = /(?:^|,)\s*sig-pp=(\(([^)]*)\)([^,]*?))(?=\s*(?:,|$))/.exec(signatureInput);
    const signatureMatch = /(?:^|,)\s*sig-pp=:([A-Za-z0-9+/=]+):/.exec(signatureHeader);
    const params = signatureInputMatch?.[1];
    const list = signatureInputMatch?.[2];
    const metadata = signatureInputMatch?.[3];
    const encodedSignature = signatureMatch?.[1];
    if (!params || !list || metadata === undefined || !encodedSignature) return false;

    const components = list.split(" ").filter(Boolean).map((name) => name.replace(/"/g, ""));
    const algorithm = /;alg="([^"]+)"/.exec(metadata)?.[1];
    const keyId = /;keyid="([^"]+)"/.exec(metadata)?.[1];
    const expires = Number(/;expires=(\d+)/.exec(metadata)?.[1]);
    if (algorithm !== "ecdsa-p256-sha256" || !keyId || !(expires * 1000 > (input.now ?? Date.now()))) return false;

    const urlParts = /^https?:\/\/([^/?#]+)([^?#]*)(\?[^#]*)?/.exec(input.callbackUrl);
    if (!urlParts) return false;
    const authority = urlParts[1];
    const path = urlParts[2];
    const query = urlParts[3];
    if (!authority) return false;
    const required = ["@method", "@authority", "@path", "content-digest", ...(query === undefined ? [] : ["@query"])];
    if (!required.every((name) => components.includes(name))) return false;

    const derived: Record<string, string | undefined> = {
      "@method": input.method.toUpperCase(),
      "@authority": authority,
      "@path": path || "/",
      "@query": query,
    };
    const lines: string[] = [];
    for (const name of components) {
      const value = name.startsWith("@") ? derived[name] : input.headers.get(name) ?? undefined;
      if (value === undefined) return false;
      lines.push(`"${name}": ${value}`);
    }
    lines.push(`"@signature-params": ${params}`);

    const pem = input.publicKeys.get(keyId);
    if (!pem) return false;
    const encodedKey = pem.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s/g, "");
    const publicKey = await crypto.subtle.importKey(
      "spki",
      base64ToBytes(encodedKey),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    return await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      derEcdsaToRaw(base64ToBytes(encodedSignature)),
      new TextEncoder().encode(lines.join("\n")),
    );
  } catch {
    return false;
  }
}

function eventSummary(event: PawaPayEvent) {
  const identifiers = [
    ["deposit", event.depositId],
    ["payout", event.payoutId],
    ["refund", event.refundId],
    ["remittance", event.remittanceId],
    ["payment", event.paymentId],
  ] as const;
  const match = identifiers.find(([, id]) => Boolean(id));
  return {
    kind: match?.[0] ?? "unknown",
    id: match?.[1] ?? null,
    status: event.status ?? "UNKNOWN",
  };
}

async function retrievePublicKeys(url: string): Promise<ReadonlyMap<string, string>> {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Public keys HTTP ${response.status}`);
  const keys = publicKeysSchema.parse(await response.json());
  return new Map(keys.map(({ id, key }) => [id, key]));
}

export async function receivePawaPayWebhook(request: Request, options: ReceiveOptions = {}): Promise<Response> {
  const rawBody = new TextEncoder().encode(await request.text());
  if (rawBody.byteLength > MAX_BODY_BYTES) return new Response("Payload too large", { status: 413 });
  const callbackUrl = options.callbackUrl ?? PAWAPAY_CALLBACK_URL;

  let publicKeys = options.publicKeys;
  if (!publicKeys) {
    try {
      publicKeys = await retrievePublicKeys(options.publicKeysUrl ?? PAWAPAY_PUBLIC_KEYS_URLS.production);
    } catch (error) {
      console.error("pawaPay public keys unavailable", error instanceof Error ? error.message : "Error");
      return new Response("Public keys unavailable", { status: 503 });
    }
  }

  const verified = await verifyPawaPayCallback({
    method: request.method,
    callbackUrl,
    headers: request.headers,
    rawBody,
    publicKeys,
    ...(options.now === undefined ? {} : { now: options.now }),
  });
  if (!verified) return new Response("Invalid signature", { status: 401 });

  let event: PawaPayEvent;
  try {
    event = eventSchema.parse(JSON.parse(new TextDecoder().decode(rawBody)));
  } catch {
    return new Response("Invalid JSON event", { status: 400 });
  }

  // Never log the payload: it can contain phone numbers, names, customer messages and metadata.
  console.info("pawaPay webhook received", JSON.stringify(eventSummary(event)));
  return Response.json({ received: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
}
