import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

type Session = { role: "shopkeeper" | "customer"; customerId?: string; exp: number };

function secret() {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 24) {
    throw new Error("SESSION_SECRET must be at least 24 characters");
  }
  return process.env.SESSION_SECRET;
}

export function hashPin(pin: string, salt: string) {
  return scryptSync(pin, salt, 32).toString("hex");
}

export function newPinSalt() {
  return randomBytes(16).toString("hex");
}

export function verifyPin(pin: string, salt: string, savedHash: string) {
  const actual = Buffer.from(hashPin(pin, salt), "hex");
  const expected = Buffer.from(savedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function sign(session: Session) {
  const body = Buffer.from(JSON.stringify(session)).toString("base64url");
  const signature = createHmac("sha256", secret()).update(body).digest("base64url");
  return `${body}.${signature}`;
}

export async function session(): Promise<Session | null> {
  const token = (await cookies()).get("khata_session")?.value;
  if (!token) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  const expected = createHmac("sha256", secret()).update(body).digest("base64url");
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const value = JSON.parse(Buffer.from(body, "base64url").toString()) as Session;
    return value.exp > Date.now() ? value : null;
  } catch {
    return null;
  }
}

export async function setSession(value: Omit<Session, "exp">) {
  (await cookies()).set("khata_session", sign({ ...value, exp: Date.now() + 7 * 86400000 }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.SESSION_COOKIE_SECURE === "true" || (process.env.SESSION_COOKIE_SECURE !== "false" && process.env.NODE_ENV === "production"),
    path: "/",
  });
}
