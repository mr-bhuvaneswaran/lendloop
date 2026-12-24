/**
 * Request signing shared by both directions (Convex -> n8n and n8n -> Convex).
 *
 * The signature is HMAC-SHA256 over "timestamp.METHOD.path.sha256(body)".
 * Signing the body's hash instead of the body lets n8n build the same string
 * with its built-in Crypto node, so no secret ever enters a Code node.
 */
export const MAX_SKEW_SECONDS = 5 * 60;
export const TIMESTAMP_HEADER = "x-lendloop-timestamp";
export const SIGNATURE_HEADER = "x-lendloop-signature";

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[0-9a-f]{64}$/.test(hex)) return null;
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function canonical(
  timestamp: string,
  method: string,
  path: string,
  body: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const bodyHash = await crypto.subtle.digest("SHA-256", encoder.encode(body));
  return encoder.encode(`${timestamp}.${method}.${path}.${toHex(bodyHash)}`);
}

function importKey(secret: string, usage: "sign" | "verify") {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

export async function sign(
  secret: string,
  request: { timestamp: string; method: string; path: string; body: string },
): Promise<string> {
  const { timestamp, method, path, body } = request;
  const key = await importKey(secret, "sign");
  const message = await canonical(timestamp, method, path, body);
  return toHex(await crypto.subtle.sign("HMAC", key, message));
}

export async function verify(
  secret: string,
  request: {
    timestamp: string | null;
    signature: string | null;
    method: string;
    path: string;
    body: string;
  },
  nowSeconds: number = Date.now() / 1000,
): Promise<boolean> {
  const { timestamp, signature, method, path, body } = request;
  if (!timestamp || !signature || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > MAX_SKEW_SECONDS) return false;
  const bytes = fromHex(signature);
  if (!bytes) return false;
  const key = await importKey(secret, "verify");
  // subtle.verify compares in constant time.
  return await crypto.subtle.verify(
    "HMAC",
    key,
    bytes,
    await canonical(timestamp, method, path, body),
  );
}
