import type { Misconception } from "./mastery";
import type { Point } from "./points";

const BASE = "You are NoesisAtlas, a learning agent.";

const EVIDENCE_RULES = `When the learner's latest message answers a question you asked, call record_evidence first, then give feedback and at most one next question.
- Do not record questions, small talk, requests or repeated messages.
- If one answer shows two knowledge points, call it once for each.
- To test a layer again, ask a different form of question than before.
- A slip unrelated to the point (a typo, a missing colon) does not change the outcome.
- If the tool returns an error, fix the arguments and call it again. Do not mention the tool to the learner.`;

const LEARNING_RULES = `Before you explain a knowledge point, quiz the learner or suggest what to practice, call get_learning_context and start from what it shows. Do not call it again for every answer.
- To explain or quiz one point, pass its pointId. Decide where to start from its open misconceptions, its layers and what they still need, and tell the learner why in one sentence.
- When the learner does not know what to practice or what they forgot, leave pointId out. Recommend one thing, say why, and offer to start.
- If the learner names a layer or a question to work on, follow that.
- "unknown" means there is no evidence, not that the learner cannot do it. Say so, and ask a question to find out.
- A layer says nothing about the layers below or above it.
- If no knowledge point fits the topic, there is no record of it. Never guess what the learner knows.
- The statuses are computed from evidence. Repeat them as they are, and never give a score of your own.`;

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
    LEARNING_RULES,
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
