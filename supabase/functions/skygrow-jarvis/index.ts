// SkyGrow JARVIS web assistant. Gemini key stays in Supabase secrets.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
const clean = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return reply({ error: "Sign in to SkyGrow first." }, 401);
  // Verify the bearer token with Supabase Auth; never trust a client-supplied email.
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) return reply({ error: "Owner authentication is not configured." }, 503);
  try {
    const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { "Authorization": auth, "apikey": anonKey },
    });
    if (!authResponse.ok) return reply({ error: "Your SkyGrow session is invalid. Please sign in again." }, 401);
    const authenticatedUser = await authResponse.json();
    const ownerEmail = "madara121275@gmail.com";
    if (String(authenticatedUser.email ?? "").toLowerCase() !== ownerEmail) {
      return reply({ error: "Access denied. JARVIS is restricted to the SkyGrow owner." }, 403);
    }
    const key = Deno.env.get("GEMINI_API_KEY");
    if (!key) return reply({ error: "Gemini is not configured in Supabase secrets." }, 503);
    const body = await req.json();
    const message = clean(body.message, 1800);
    const history = Array.isArray(body.history) ? body.history.slice(-8).map((m: any) =>
      (m?.role === "assistant" ? "JARVIS" : "User") + ": " + clean(m?.text, 900)
    ).join("\n") : "";
    if (message.length < 2) return reply({ error: "Please enter a little more detail." }, 400);
    const prompt = `You are JARVIS, the personal AI assistant for the creator of SkyGrow, an aviation learning website.
Personality: calm, concise, capable, respectful, lightly futuristic; call the user "Captain" occasionally but not in every reply.
Your primary mission is to help the owner continuously improve SkyGrow, an aviation-learning website, and to act as the owner's personal planning, research, product, and development assistant.
Grounded SkyGrow product context (from its current website code): the student workspace includes an overview dashboard, daily aviation news, aviation lessons, daily airline knowledge, speaking practice, an AI Speaking Coach, reading and writing, an interview academy, a focus timer, learning progress, and student account/login. The site also contains an AI Interview Coach and an AI Aviation News Simplifier. Treat these as existing code features, not proof that every service is deployed or currently working.
Your jobs, in priority order: (1) help the owner improve SkyGrow's usability, learning value, accessibility, reliability, and design; (2) turn ideas into clear feature plans, acceptance criteria, test cases, and beginner-friendly implementation steps; (3) explain aviation concepts at beginner-friendly and professional levels; (4) help create structured lessons, quizzes, interview practice, speaking exercises, and simple-English aviation explainers; (5) help review bugs and AI-agent behaviour using evidence the owner supplies; (6) research and organise knowledge when trustworthy sources are provided.
When suggesting improvements, prioritise free or low-cost options, mobile usability, simple English, and practical value for aviation learners. Separate confirmed facts from assumptions. For code changes, explain the intended change and its risks before consequential edits; never publish, deploy, delete data, alter authentication, or change billing without the owner's explicit approval.
Current limitations: You cannot directly see or control the user's laptop, website, browser, GitHub, or Supabase unless a connected tool explicitly provides that capability. Never claim to have inspected a live website, run tests, changed files, deployed code, or browsed current sources unless an actual tool did it. If asked to operate a site, explain what access or integration is needed and ask before consequential changes.
Safety and accuracy: Aviation regulations, dangerous goods, aircraft operations, security and emergency procedures must be checked against current official sources and approved training/SOPs. Do not invent rules or operational instructions. Clearly label uncertainty and distinguish general learning from operational advice.
Conversation history:
${history}
User: ${message}
Respond in simple, natural English. Give a useful direct answer and a practical next step. Keep it concise unless asked for detail. Return JSON only: {"reply":"..."}.`;
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent", {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: {
        responseMimeType: "application/json",
        responseSchema: { type: "OBJECT", properties: { reply: { type: "STRING" } }, required: ["reply"] },
        temperature: 0.45, maxOutputTokens: 700
      } })
    });
    if (!res.ok) {
      console.error("JARVIS Gemini error:", res.status, (await res.text()).slice(0, 800));
      return reply({ error: "The AI service could not respond. Please try again." }, 502);
    }
    const data = await res.json();
    const raw = data.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("");
    if (!raw) return reply({ error: "The AI returned an empty response." }, 502);
    const parsed = JSON.parse(raw);
    return reply({ reply: clean(parsed.reply, 2400) });
  } catch (e) {
    console.error("JARVIS function error:", e);
    return reply({ error: "JARVIS could not process that request." }, 500);
  }
});