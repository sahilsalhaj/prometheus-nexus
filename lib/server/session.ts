import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const secure = process.env.NODE_ENV === "production";
export const cookieName = secure ? "__Host-prometheus-session" : "prometheus-session";
export const sessionAge = 8 * 60 * 60;
export const cookieOptions = { httpOnly: true, secure, sameSite: "strict", path: "/" } as const;

function sign(value: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) return null;
  return createHmac("sha256", secret).update(value).digest("base64url");
}

export function createSession() {
  const payload = `${Math.floor(Date.now() / 1000) + sessionAge}.${randomBytes(24).toString("base64url")}`;
  const signature = sign(payload);
  return signature ? `${payload}.${signature}` : null;
}

export async function sessionExpiry() {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token || !/^\d{10,11}\.[\w-]{32}\.[\w-]{43}$/.test(token)) return null;
  const [expiry, nonce, signature] = token.split(".");
  const expected = sign(`${expiry}.${nonce}`);
  return expected && timingSafeEqual(Buffer.from(expected), Buffer.from(signature)) &&
    Number(expiry) * 1000 > Date.now() ? Number(expiry) * 1000 : null;
}

export function matchesPassword(value: string) {
  const password = process.env.DASHBOARD_PASSWORD;
  if (!password) return false;
  const digest = (input: string) => createHash("sha256").update(input).digest();
  return timingSafeEqual(digest(value), digest(password));
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (!origin || (site && site !== "same-origin")) return false;
  // Use the request host because self-hosted Next.js can use an internal bind address for request.url.
  const host = request.headers.get("host");
  try {
    const parsed = new URL(origin);
    const protocol = secure ? "https:" : new URL(request.url).protocol;
    return parsed.origin === origin && parsed.host === host && parsed.protocol === protocol;
  } catch {
    return false;
  }
}

