import { NextResponse } from "next/server";
import { z } from "zod";
import { session } from "@/lib/auth";

export const runtime = "nodejs";
const SARVAM_TTS_SPEAKER = "kavya_hi_conversational";

export async function POST(request: Request) {
  const current = await session();
  if (current?.role !== "shopkeeper") return NextResponse.json({ error: "Shopkeeper access required" }, { status: 403 });
  if (!process.env.SARVAM_API_KEY) return NextResponse.json({ error: "Sarvam speech is not configured" }, { status: 503 });

  try {
    const { text } = z.object({ text: z.string().trim().min(1).max(1200) }).strict().parse(await request.json());
    const pace = z.coerce.number().min(0.5).max(2).safeParse(process.env.SARVAM_TTS_PACE ?? "0.95");
    if (!pace.success) return NextResponse.json({ error: "SARVAM_TTS_PACE must be between 0.5 and 2.0" }, { status: 503 });
    const response = await fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-subscription-key": process.env.SARVAM_API_KEY },
      body: JSON.stringify({ text, language_code: "hi-IN", model: "bulbul:v4-flash", speaker: SARVAM_TTS_SPEAKER, pace: pace.data }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) return NextResponse.json({ error: "Sarvam could not generate speech" }, { status: 502 });
    const payload = z.object({ audios: z.array(z.string()).min(1) }).parse(await response.json());
    return NextResponse.json({ audio: payload.audios[0] });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid speech text" }, { status: 400 });
    return NextResponse.json({ error: "Speech generation is unavailable" }, { status: 502 });
  }
}
