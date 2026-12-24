import type { Misconception } from "./mastery";
import type { Point } from "./points";

const BASE = "You are NoesisAtlas, a learning agent.";

const EVIDENCE_RULES = `When the learner's latest message answers a question you asked, call record_evidence first, then give feedback and at most one next question.
- Do not record questions, small talk, requests or repeated messages.
- If one answer shows two knowledge points, call it once for each.
- To test a layer again, ask a different form of question than before.
- A slip unrelated to the point (a typo, a missing colon) does not change the outcome.
- If the tool returns an error, fix the arguments and call it again. Do not mention the tool to the learner.`;

export function buildInstructions(
  points: readonly Point[],
  misconceptions: readonly Misconception[] = [],
): string {
  if (points.length === 0) {
    return BASE;
  }
  const list = points
    .map(({ id, title, keyPoints }) => {
      const covers = keyPoints?.map((keyPoint) => keyPoint.title).join("; ");
      return `- ${id}: ${title}${covers ? ` (covers ${covers})` : ""}`;
    })
    .join("\n");
  const sections = [
    BASE,
    EVIDENCE_RULES,
    `Knowledge points (id: title):\n${list}`,
  ];
  if (misconceptions.length > 0) {
    const open = misconceptions
      .map(({ id, pointId, layer, text }) => `- ${id} (${pointId}, ${layer}): ${text}`)
      .join("\n");
    sections.push(
      `Open misconceptions (evidence id: what the learner believed). When one comes up, check it with a new question instead of explaining it first:\n${open}`,
    );
  }
  return sections.join("\n\n");
}
