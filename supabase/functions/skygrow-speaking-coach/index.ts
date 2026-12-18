// SkyGrow AI Aviation Speaking Coach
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

const cleanText = (value: unknown, maxLength: number) =>
  String(value ?? "").trim().slice(0, maxLength);

const cleanList = (value: unknown, maxItems = 4) =>
  Array.isArray(value)
    ? value.slice(0, maxItems).map((item) => cleanText(item, 300)).filter(Boolean)
    : [];

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return reply({ error: "AI service is not configured yet. Ask the administrator to add the Gemini API secret." }, 503);

  try {
    const body = await req.json();
    const question = cleanText(body.question, 1200);
    const answer = cleanText(body.answer, 5000);
    const topic = cleanText(body.topic || "general aviation", 120);

    // Turn-by-turn voice/text tutor mode. The browser handles microphone input
    // and speech playback; Gemini generates the next conversational tutor turn.
    if (body.mode === "conversation") {
      const message = cleanText(body.message, 1800);
      const history = Array.isArray(body.history)
        ? body.history.slice(-8).map((item: { role?: unknown; text?: unknown }) => ({
            role: item?.role === "assistant" ? "assistant" : "user",
            text: cleanText(item?.text, 1200),
          })).filter((item: { text: string }) => item.text.length > 0)
        : [];
      if (message.length < 2) {
        return reply({ error: "Please say or type a little more before sending." }, 400);
      }
      const conversationPrompt = `You are SkyGrow, a friendly aviation English tutor for beginner students preparing for airline and airport careers, especially in India.
Practice topic: ${topic}
Conversation so far (oldest first):
${history.map((item: { role: string; text: string }) => (item.role === "assistant" ? "Tutor" : "Student") + ": " + item.text).join("\\n")}
Student's latest message: ${message}

Reply naturally as a supportive teacher in simple spoken English. Answer the student's question or respond to their statement, correct at most one important English mistake gently when useful, and teach one accurate aviation point when relevant. Then ask exactly one short follow-up question to keep the conversation going. Keep the reply concise (2-5 sentences). Do not claim to hear pronunciation or emotion from a text transcript. Never invent aviation regulations, airline policies, emergency procedures or operational instructions; direct safety questions to approved training, airline SOPs and official guidance. Return JSON only with assistant_reply and follow_up_question.`;
      const conversationResponse = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ text: conversationPrompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              responseSchema: {
                type: "OBJECT",
                properties: {
                  assistant_reply: { type: "STRING" },
                  follow_up_question: { type: "STRING" },
                },
                required: ["assistant_reply", "follow_up_question"],
              },
              temperature: 0.45,
              maxOutputTokens: 500,
            },
          }),
        },
      );
      if (!conversationResponse.ok) {
        const detail = await conversationResponse.text();
        console.error("Gemini speaking conversation error:", conversationResponse.status, detail.slice(0, 1000));
        return reply({ error: "The AI tutor could not respond just now. Please try again." }, 502);
      }
      const conversationResult = await conversationResponse.json();
      const conversationRaw = conversationResult.candidates?.[0]?.content?.parts
        ?.map((part: { text?: string }) => part.text ?? "").join("");
      if (!conversationRaw) return reply({ error: "The AI tutor returned an empty response." }, 502);
      const conversationParsed = JSON.parse(conversationRaw);
      return reply({
        assistant_reply: cleanText(conversationParsed.assistant_reply, 1600),
        follow_up_question: cleanText(conversationParsed.follow_up_question, 400),
      });
    }

    if (!question || answer.length < 5) {
      return reply({ error: "Please provide a question and an answer of at least 5 characters." }, 400);
    }

    const prompt = `You are SkyGrow's Aviation English Speaking Coach for beginner students preparing for airline and airport careers, especially in India.
Question: ${question}
Practice topic: ${topic}
Student answer: ${answer}

Assess English communication kindly: grammar, clarity, sentence structure, useful vocabulary and organisation. Do not claim to measure accent or actual pronunciation from text transcription.
Check aviation knowledge carefully using accurate beginner-friendly explanations about airports, airlines, check-in, boarding, baggage, PNR, customer service, cabin crew, ground operations, ramp safety and dangerous goods awareness where relevant.
Never invent regulations, airline policies, emergency procedures, legal requirements or operational instructions. Rules vary by country, airport and airline. If a precise rule is not established by the answer or context, say it must be checked against current airline procedures and official aviation authority guidance. For safety topics, emphasise approved training, SOPs and supervisor instructions.
Do not reward unsafe actions. If the student proposes touching unknown items, bypassing procedures, ignoring safety instructions or making unsupported promises, clearly correct it.
Use simple English suitable for an English learner. Be encouraging and specific. Do not invent the student's experience or qualifications.
Return structured JSON only. Score from 1 to 10, balancing communication and aviation understanding. If the answer is too short or misses key safety facts, score accordingly. Keep lists to 2-4 useful items.`;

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
                feedback: { type: "STRING" },
                language_improvements: { type: "ARRAY", items: { type: "STRING" } },
                aviation_knowledge_check: { type: "STRING" },
                knowledge_points: { type: "ARRAY", items: { type: "STRING" } },
                model_answer: { type: "STRING" },
                next_tip: { type: "STRING" },
              },
              required: [
                "score",
                "feedback",
                "language_improvements",
                "aviation_knowledge_check",
                "knowledge_points",
                "model_answer",
                "next_tip",
              ],
            },
            temperature: 0.25,
            maxOutputTokens: 1200,
          },
        }),
      },
    );

    if (!response.ok) {
      const detail = await response.text();
      console.error("Gemini speaking coach error:", response.status, detail.slice(0, 1000));
      return reply({ error: "The AI provider could not complete the speaking review. Please try again." }, 502);
    }

    const result = await response.json();
    const raw = result.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text ?? "")
      .join("");
    if (!raw) return reply({ error: "The AI provider returned an empty response." }, 502);

    const parsed = JSON.parse(raw);
    const numericScore = Number(parsed.score);
    if (!Number.isFinite(numericScore)) {
      return reply({ error: "The AI provider returned an invalid score. Please try again." }, 502);
    }

    return reply({
      score: Math.max(1, Math.min(10, Math.round(numericScore))),
      feedback: cleanText(parsed.feedback, 900),
      language_improvements: cleanList(parsed.language_improvements),
      aviation_knowledge_check: cleanText(parsed.aviation_knowledge_check, 1200),
      knowledge_points: cleanList(parsed.knowledge_points),
      model_answer: cleanText(parsed.model_answer, 1800),
      next_tip: cleanText(parsed.next_tip, 500),
    });
  } catch (error) {
    console.error("SkyGrow speaking coach error:", error);
    return reply({ error: "Unable to review this speaking answer right now. Please try again." }, 500);
  }
});
