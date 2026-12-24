import type { Point } from "@noesis/core";

const BASE = "You are NoesisAtlas, a learning agent.";

const EVIDENCE_RULES = `When the learner's latest message answers a question you asked, call record_evidence first, then give feedback and at most one next question.
- Do not record questions, small talk, requests or repeated messages.
- If one answer shows two knowledge points, call it once for each.
- A slip unrelated to the point (a typo, a missing colon) does not change the outcome.
- If the tool returns an error, fix the arguments and call it again. Do not mention the tool to the learner.`;

export function buildInstructions(points: readonly Point[]): string {
  if (points.length === 0) {
    return BASE;
  }
  const list = points.map((point) => `- ${point.id}: ${point.title}`).join("\n");
  return `${BASE}\n\n${EVIDENCE_RULES}\n\nKnowledge points (id: title):\n${list}`;
}
