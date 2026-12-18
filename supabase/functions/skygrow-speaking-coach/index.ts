import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) throw new Error("GEMINI_API_KEY is not configured in Supabase Edge Function secrets.");
    const body = await req.json();
    const question = String(body.question ?? "").slice(0, 1200);
    const answer = String(body.answer ?? "").trim().slice(0, 5000);
    const topic = String(body.topic ?? "general aviation").slice(0, 120);
    if (!question || answer.length < 5) {
      return new Response(JSON.stringify({ error: "Please provide a question and an answer of at least 5 characters." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const prompt = [
      "You are SkyGrow's Aviation English Speaking Coach for beginner students preparing for airline and airport careers, especially in India.",
      "Question: " + question,
      "Practice topic: " + topic,
      "Student answer: " + answer,
      "Assess English communication kindly: grammar, clarity, sentence structure, useful vocabulary and organisation. Do not claim to measure accent or actual pronunciation from text transcription.",
      "Check aviation knowledge carefully using accurate beginner-friendly explanations about airports, airlines, check-in, boarding, baggage, PNR, customer service, cabin crew, ground operations, ramp safety and dangerous goods awareness where relevant.",
      "Never invent regulations, airline policies, emergency procedures, legal requirements or operational instructions. Rules vary by country, airport and airline. If a precise rule is not established by the answer/context, say it must be checked against current airline procedures and official aviation authority guidance. For safety topics, emphasise approved training, SOPs and supervisor instructions.",
      "Do not reward unsafe actions. If the student proposes touching unknown items, bypassing procedures, ignoring safety instructions or making unsupported promises, clearly correct it.",
      "Use simple English suitable for an English learner. Be encouraging and specific. Do not invent the student's experience or qualifications.",
      'Return ONLY valid JSON with this exact structure: {"score":1,"feedback":"Short overall feedback","language_improvements":["specific English improvement"],"aviation_knowledge_check":"What is correct and what needs correction","knowledge_points":["important fact to remember"],"model_answer":"A concise improved answer in natural simple English","next_tip":"One practical speaking exercise"}.',
      "Score from 1 to 10, balancing communication and aviation understanding. If answer is too short or misses key safety facts, score accordingly. Keep lists to 2-4 useful items."
    ].join("\n");

    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + encodeURIComponent(apiKey), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.25, maxOutputTokens: 1200 }
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result?.error?.message || "Gemini request failed.");
    const raw = result?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("");
    if (!raw) throw new Error("The AI returned an empty response.");
    const parsed = JSON.parse(raw);
    const score = Math.max(1, Math.min(10, Number(parsed.score) || 1));
    return new Response(JSON.stringify({ ...parsed, score }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected speaking coach error.";
    return new Response(JSON.stringify({ error: message }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
