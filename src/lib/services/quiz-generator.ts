import { env } from "@/lib/config/env";
import { createId } from "@/lib/utils/id";

const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";

const QUIZ_MODELS = [
  "qwen/qwen3-vl-30b-a3b-thinking",
  "meta-llama/llama-3.1-8b-instruct:free",
  "qwen/qwen-2.5-7b-instruct:free",
] as const;

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
  difficulty: "easy" | "medium" | "hard";
}

interface OpenRouterResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

const APTITUDE_PROMPT = `You are an expert aptitude test question generator.

Generate exactly 10 multiple-choice aptitude questions covering these topics:
- Logical reasoning
- Quantitative aptitude (percentages, ratios, averages)
- Number series and patterns
- Data interpretation
- Probability and combinatorics
- Time, speed, and distance
- Profit and loss

Difficulty distribution: 3 easy, 4 medium, 3 hard.

Return ONLY a valid JSON array (no markdown, no explanation, no wrapping) with exactly 10 objects in this structure:

[
  {
    "question": "The question text",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correctAnswer": 0,
    "explanation": "Step-by-step explanation of the correct answer",
    "difficulty": "easy"
  }
]

Rules:
- Each object MUST have exactly 4 options.
- "correctAnswer" is a zero-based index (0, 1, 2, or 3) pointing to the correct option.
- "difficulty" must be one of: "easy", "medium", "hard".
- "explanation" must clearly explain why the answer is correct.
- All questions must be unique and well-formed.
- Return ONLY the JSON array. No text before or after it.`;

const VERBAL_PROMPT = `You are an expert verbal ability test question generator.

Generate exactly 10 multiple-choice verbal ability questions covering these topics:
- Grammar and sentence correction
- Vocabulary and word meanings
- Sentence completion (fill in the blanks)
- Analogies and word relationships
- Reading comprehension (short passages with questions)
- Critical reasoning
- Synonyms and antonyms

Difficulty distribution: 3 easy, 4 medium, 3 hard.

Return ONLY a valid JSON array (no markdown, no explanation, no wrapping) with exactly 10 objects in this structure:

[
  {
    "question": "The question text",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correctAnswer": 0,
    "explanation": "Clear explanation of why this is the correct answer",
    "difficulty": "easy"
  }
]

Rules:
- Each object MUST have exactly 4 options.
- "correctAnswer" is a zero-based index (0, 1, 2, or 3) pointing to the correct option.
- "difficulty" must be one of: "easy", "medium", "hard".
- "explanation" must clearly explain why the answer is correct.
- All questions must be unique and well-formed.
- Return ONLY the JSON array. No text before or after it.`;

function getPrompt(type: "aptitude" | "verbal"): string {
  return type === "aptitude" ? APTITUDE_PROMPT : VERBAL_PROMPT;
}

function extractJson(text: string): string {
  let cleaned = text.trim();

  // Strip markdown code fences
  if (cleaned.startsWith("```json")) {
    cleaned = cleaned.replace(/^```json\s*/, "").replace(/\s*```$/, "");
  } else if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```\s*/, "").replace(/\s*```$/, "");
  }

  // Find the JSON array boundaries
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start !== -1 && end !== -1 && end > start) {
    cleaned = cleaned.slice(start, end + 1);
  }

  return cleaned.trim();
}

const VALID_DIFFICULTIES = new Set(["easy", "medium", "hard"]);

function validateAndNormalize(raw: unknown[]): QuizQuestion[] {
  const questions: QuizQuestion[] = [];

  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;

    const q = item as Record<string, unknown>;

    const question = typeof q.question === "string" ? q.question.trim() : "";
    if (!question) continue;

    const options = Array.isArray(q.options)
      ? q.options.filter((o): o is string => typeof o === "string" && o.trim().length > 0)
      : [];
    if (options.length !== 4) continue;

    const correctAnswer = typeof q.correctAnswer === "number" ? q.correctAnswer : -1;
    if (correctAnswer < 0 || correctAnswer > 3 || !Number.isInteger(correctAnswer)) continue;

    const explanation = typeof q.explanation === "string" ? q.explanation.trim() : "No explanation provided.";
    const difficulty = typeof q.difficulty === "string" && VALID_DIFFICULTIES.has(q.difficulty)
      ? (q.difficulty as "easy" | "medium" | "hard")
      : "medium";

    questions.push({
      id: createId("q"),
      question,
      options,
      correctAnswer,
      explanation,
      difficulty,
    });
  }

  return questions;
}

async function callOpenRouter(systemPrompt: string, temperature: number): Promise<string> {
  let lastError: Error | null = null;

  for (const model of QUIZ_MODELS) {
    try {
      const response = await fetch(OPENROUTER_API_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.openRouterApiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": env.openRouterSiteUrl ?? "http://localhost:3000",
          "X-Title": env.openRouterAppName,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: "Generate the quiz now." },
          ],
          temperature,
          top_p: 0.95,
          max_tokens: 4096,
        }),
      });

      if (!response.ok) {
        const errorBody = await response.text();
        lastError = new Error(`Model ${model} failed (${response.status}): ${errorBody}`);
        continue;
      }

      const data: OpenRouterResponse = await response.json();
      const content = data.choices?.[0]?.message?.content;

      if (!content) {
        lastError = new Error(`Model ${model} returned no content`);
        continue;
      }

      return content;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      continue;
    }
  }

  throw lastError ?? new Error("All quiz generation models failed");
}

export async function generateQuizQuestions(
  type: "aptitude" | "verbal",
  count = 10
): Promise<QuizQuestion[]> {
  const systemPrompt = getPrompt(type);

  // First attempt
  let rawText = await callOpenRouter(systemPrompt, 0.8);
  let jsonText = extractJson(rawText);
  let parsed: unknown;

  try {
    parsed = JSON.parse(jsonText);
  } catch {
    // Retry once with lower temperature and stricter instruction
    rawText = await callOpenRouter(
      systemPrompt + "\n\nIMPORTANT: You MUST return ONLY a valid JSON array. No other text whatsoever.",
      0.3
    );
    jsonText = extractJson(rawText);
    parsed = JSON.parse(jsonText); // Let this throw if it still fails
  }

  if (!Array.isArray(parsed)) {
    throw new Error("Invalid response format: expected a JSON array of questions");
  }

  const questions = validateAndNormalize(parsed);

  if (questions.length === 0) {
    throw new Error("Failed to generate valid quiz questions. Please try again.");
  }

  return questions.slice(0, count);
}
