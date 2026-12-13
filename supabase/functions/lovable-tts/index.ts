import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { generateSpeech, GatewayError } from "npm:@lovable.dev/ai-gateway";
import { z } from "npm:zod@3.25.76";
import { hasWaveHeader, wrapPcmAsWav } from "../_shared/audio.ts";
import type {} from "../_shared/ai-gateway/models.d.ts";

const RequestSchema = z.object({
  text: z.string().trim().min(1).max(5000),
  language: z.enum(["pt-BR", "en-US", "fr-FR", "es-ES"]),
}).strict();

const voiceNames = {
  "pt-BR": "Kore",
  "en-US": "Aoede",
  "fr-FR": "Leda",
  "es-ES": "Zephyr",
} as const;

const jsonResponse = (status: number, error: string) => new Response(JSON.stringify({ error }), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse(405, "method_not_allowed");

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return jsonResponse(401, "unauthorized");

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) return jsonResponse(500, "server_configuration_error");

  const supabase = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const { data: userData, error: authError } = await supabase.auth.getUser(authorization.slice(7).trim());
  if (authError || !userData.user) return jsonResponse(401, "unauthorized");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonResponse(400, "invalid_json");
  }
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) return jsonResponse(400, "invalid_request");

  const { text, language } = parsed.data;
  try {
    const audio = await generateSpeech({
      model: "google/gemini-3.1-flash-tts-preview",
      contents: [{ role: "user", parts: [{ text }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          languageCode: language,
          voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceNames[language] } },
        },
      },
    }, { signal: req.signal });

    const bytes = new Uint8Array(await audio.arrayBuffer());
    if (bytes.length === 0) return jsonResponse(502, "empty_audio_response");

    const contentType = audio.contentType.toLowerCase();
    const alreadyWave = hasWaveHeader(bytes);
    const encodedAudio = ["mpeg", "mp3", "ogg", "flac", "aac", "webm", "mp4"].some((format) =>
      contentType.includes(format)
    );
    if (contentType.includes("wav") && !alreadyWave) return jsonResponse(502, "invalid_wave_response");
    const bodyBytes = alreadyWave || encodedAudio ? bytes : wrapPcmAsWav(bytes);
    const outputType = alreadyWave || !encodedAudio ? "audio/wav" : audio.contentType;

    return new Response(bodyBytes, {
      headers: {
        ...corsHeaders,
        "Cache-Control": "no-store",
        "Content-Type": outputType,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof GatewayError) {
      console.error("Lovable TTS gateway request failed", {
        code: error.code,
        httpStatus: error.httpStatus,
        outcome: error.outcome,
        requestId: error.ids?.requestId,
        runId: error.ids?.runId,
      });
      if (error.httpStatus === 402) return jsonResponse(402, "speech_credits_required");
      if (error.httpStatus === 429) return jsonResponse(429, "speech_rate_limited");
    } else {
      console.error("Lovable TTS request failed", error instanceof Error ? error.message : "unknown_error");
    }
    return jsonResponse(502, "speech_generation_failed");
  }
});