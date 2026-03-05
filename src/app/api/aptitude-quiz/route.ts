import { ok } from "@/lib/api/http";
import { routeError } from "@/lib/api/route-helpers";
import { generateQuizQuestions } from "@/lib/services/quiz-generator";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const questions = await generateQuizQuestions("aptitude");
    return ok(questions);
  } catch (error) {
    return routeError(error);
  }
}
