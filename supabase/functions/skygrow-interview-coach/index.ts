// SkyGrow AI Interview Coach
// Deploy as a Supabase Edge Function. Keep GEMINI_API_KEY in Supabase secrets only.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return reply({ error: "AI service is not configured yet." }, 503);

  try {
    const body = await req.json();
    const question = String(body.question ?? "").trim().slice(0, 1200);
    const answer = String(body.answer ?? "").trim().slice(0, 5000);
    const role = String(body.role ?? "Airline position").trim().slice(0, 100);

    if (!question || !answer) return reply({ error: "A question and answer are required." }, 400);
    if (answer.length < 8) return reply({ error: "Please provide a little more detail in your answer." }, 400);

    const prompt = `You are SkyGrow's supportive airline interview coach for students in India.
Evaluate the candidate's answer for the role: ${role}.
Interview question: ${question}
Candidate answer: ${answer}

Give fair, practical feedback in simple English. Do not reward length alone. Assess relevance, clarity, professionalism, customer service mindset, safety awareness where relevant, and use of a real example. Never invent experience or qualifications for the candidate. If the answer describes unsafe practice, clearly correct it.
Return ONLY valid JSON with this exact structure:
{
 "score": 1,
 "strengths": ["short point"],
 "improvements": ["short actionable point"],
 "corrected_answer": "A natural sample answer that does not invent personal facts; use placeholders where personal details are needed.",
 "tip": "One practical thing to practise next."
}
Score must be a number from 1 to 10. strengths and improvements must each be arrays of 1 to 4 short strings. Keep corrected_answer under 180 words.`;

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                score: { type: "NUMBER" },
                strengths: { type: "ARRAY", items: { type: "STRING" } },
                improvements: { type: "ARRAY", items: { type: "STRING" } },
                corrected_answer: { type: "STRING" },
                tip: { type: "STRING" },
              },
              required: ["score", "strengths", "improvements", "corrected_answer", "tip"],
            },
          },
        }),
      },
    );

    if (!response.ok) {
      const detail = await response.text();
      console.error("Gemini API error:", response.status, detail.slice(0, 1000));
      return reply({ error: "The AI provider could not complete the review. Please try again." }, 502);
    }

    const result = await response.json();
    const text = result.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("");
    if (!text) return reply({ error: "The AI provider returned an empty response." }, 502);

    const parsed = JSON.parse(text);
    const score = Math.max(1, Math.min(10, Math.round(Number(parsed.score) || 1)));
    const cleanList = (value: unknown) =>
      Array.isArray(value) ? value.slice(0, 4).map((item) => String(item).slice(0, 300)) : [];

    return reply({
      score,
      strengths: cleanList(parsed.strengths),
      improvements: cleanList(parsed.improvements),
      corrected_answer: String(parsed.corrected_answer ?? "").slice(0, 1600),
      tip: String(parsed.tip ?? "").slice(0, 500),
    });
  } catch (error) {
    console.error("SkyGrow coach error:", error);
    return reply({ error: "Unable to review this answer right now. Please try again." }, 500);
  }
});
