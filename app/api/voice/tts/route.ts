import { NextResponse } from "next/server";
import { z } from "zod";
import { SarvamAIClient } from "sarvamai";
import { session } from "@/lib/auth";

export const runtime = "nodejs";
const SARVAM_TTS_SPEAKER = "shalini_enhi_customer";
const SARVAM_TTS_PACE = 1.1;
const SARVAM_TTS_PITCH = -0.1;

export async function POST(request: Request) {
  const current = await session();
  if (current?.role !== "shopkeeper") return NextResponse.json({ error: "Shopkeeper access required" }, { status: 403 });
  if (!process.env.SARVAM_API_KEY) return NextResponse.json({ error: "Sarvam speech is not configured" }, { status: 503 });

  try {
    const { text, requestId } = z.object({ text: z.string().trim().min(1).max(1200), requestId: z.uuid().optional() }).strict().parse(await request.json());
    const startedAt = Date.now();
    const client = new SarvamAIClient({ apiSubscriptionKey: process.env.SARVAM_API_KEY });
    const audio = await client.textToSpeech.convertStream({
      text,
      language_code: "hi-IN",
      model: "bulbul:v4-flash",
      speaker: SARVAM_TTS_SPEAKER,
      pace: SARVAM_TTS_PACE,
      speech_sample_rate: 24000,
      pitch: SARVAM_TTS_PITCH,
      output_audio_codec: "mp3",
    });
    const upstream = audio.stream();
    if (!upstream) throw new Error("Speech stream is unavailable");
    const reader = upstream.getReader();
    let firstChunk = true;
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const next = await reader.read();
          if (next.done) {
            controller.close();
            return;
          }
          const chunk = next.value;
          if (!chunk) { controller.close(); return; }
          if (firstChunk) {
            firstChunk = false;
            console.info(JSON.stringify({ event: "khata_tts_first_chunk", requestId, elapsedMs: Date.now() - startedAt, bytes: chunk.byteLength }));
          }
          controller.enqueue(chunk);
        } catch {
          controller.error(new Error("Speech stream failed"));
        }
      },
      async cancel() {
        await reader.cancel();
      },
    });
    return new Response(body, {
      headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid speech text" }, { status: 400 });
    return NextResponse.json({ error: "Speech generation is unavailable" }, { status: 502 });
  }
}
