// SkyGrow Daily News Simplifier
// Keep GEMINI_API_KEY in Supabase Edge Function secrets only.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return reply({ error: "AI news service is not configured yet." }, 503);
  try {
    const body = await req.json();
    const title = String(body.title ?? "").trim().slice(0, 500);
    const article = String(body.article ?? "").trim().slice(0, 7000);
    if (!title || article.length < 40) return reply({ error: "The news feed did not provide enough article text to simplify." }, 400);
    const prompt = `You are the aviation news teacher for SkyGrow students in India.
Rewrite the supplied news material into easy, simple English for beginner students.
Do not add facts, dates, names, numbers, quotes, causes or outcomes that are not in the source. If a detail is unclear, say it is not specified. Keep the meaning accurate and neutral. Do not copy long passages word-for-word. Explain aviation terms in a short glossary.
Headline: ${title}
Source material:
${article}

Return only JSON:
{
 "simple_title": "short accurate headline",
 "summary": "2 or 3 very simple sentences",
 "article": "A clear 3 to 6 paragraph explanation in simple English, using only source facts",
 "key_terms": [{"term":"aviation word","meaning":"simple explanation"}]
}
Use short sentences and familiar words. Keep article under 220 words and glossary to at most 5 terms. If source material is only a short snippet, explain only what it supports and clearly say the source excerpt is limited.`;
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              simple_title: { type: "STRING" },
              summary: { type: "STRING" },
              article: { type: "STRING" },
              key_terms: { type: "ARRAY", items: { type: "OBJECT", properties: { term: { type: "STRING" }, meaning: { type: "STRING" } }, required: ["term", "meaning"] } }
            },
            required: ["simple_title", "summary", "article", "key_terms"]
          }
        })
      })
    });
    if (!response.ok) {
      console.error("Gemini news error:", response.status, (await response.text()).slice(0, 800));
      return reply({ error: "AI could not simplify this story right now. Please try again later." }, 502);
    }
    const result = await response.json();
    const raw = result.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("");
    if (!raw) return reply({ error: "AI returned an empty result." }, 502);
    const parsed = JSON.parse(raw);
    const terms = Array.isArray(parsed.key_terms) ? parsed.key_terms.slice(0, 5).map((x: {term?:unknown;meaning?:unknown}) => ({ term: String(x.term ?? "").slice(0,80), meaning: String(x.meaning ?? "").slice(0,240) })) : [];
    return reply({
      simple_title: String(parsed.simple_title ?? title).slice(0,300),
      summary: String(parsed.summary ?? "").slice(0,700),
      article: String(parsed.article ?? "").slice(0,2200),
      key_terms: terms
    });
  } catch (error) {
    console.error("SkyGrow news simplifier error:", error);
    return reply({ error: "Unable to simplify this news story right now." }, 500);
  }
});