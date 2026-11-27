import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { hashPin, session, setSession, verifyPin } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET() {
  const current = await session();
  return NextResponse.json({ session: current ? { role: current.role, customerId: current.customerId } : null });
}

export async function POST(request: Request) {
  const data = await request.json();
  if (data.action === "logout") {
    const response = NextResponse.json({ ok: true });
    response.cookies.set("khata_session", "", { maxAge: 0, path: "/" });
    return response;
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const rateKey = createHash("sha256").update(ip + ":" + String(data.role) + ":" + String(data.code ?? "").trim().toUpperCase()).digest("hex");
  const store = await db();
  const limit = await store.query("INSERT INTO login_attempts(key,attempts,expires_at) VALUES($1,1,now()+interval '15 minutes') ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN login_attempts.expires_at < now() THEN 1 ELSE login_attempts.attempts+1 END, expires_at=CASE WHEN login_attempts.expires_at < now() THEN now()+interval '15 minutes' ELSE login_attempts.expires_at END RETURNING attempts", [rateKey]);
  if (limit.rows[0].attempts > 10) return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
  if (data.role === "shopkeeper") {
    if (!process.env.SHOPKEEPER_PASSWORD) return NextResponse.json({ error: "Shopkeeper password is not configured" }, { status: 503 });
    const salt = "shopkeeper";
    const supplied = hashPin(String(data.password ?? ""), salt);
    const expected = hashPin(process.env.SHOPKEEPER_PASSWORD, salt);
    if (!timingSafeEqual(Buffer.from(supplied, "hex"), Buffer.from(expected, "hex"))) return NextResponse.json({ error: "Incorrect password" }, { status: 401 });
    await store.query("DELETE FROM login_attempts WHERE key=$1", [rateKey]);
    await setSession({ role: "shopkeeper" });
    return NextResponse.json({ role: "shopkeeper" });
  }
  if (data.role === "customer") {
    const result = await store.query("SELECT id, pin_salt, pin_hash FROM customers WHERE code=$1 AND active=true", [String(data.code ?? "").trim().toUpperCase()]);
    const customer = result.rows[0];
    if (!verifyPin(String(data.pin ?? ""), customer?.pin_salt ?? "invalid-user", customer?.pin_hash ?? "00".repeat(32)) || !customer) {
      return NextResponse.json({ error: "Incorrect ID or PIN" }, { status: 401 });
    }
    await store.query("DELETE FROM login_attempts WHERE key=$1", [rateKey]);
    await setSession({ role: "customer", customerId: customer.id });
    return NextResponse.json({ role: "customer" });
  }
  return NextResponse.json({ error: "Invalid sign-in" }, { status: 400 });
}
