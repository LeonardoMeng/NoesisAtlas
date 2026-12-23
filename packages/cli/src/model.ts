import type {
  ModelEvent,
  ModelProvider,
  ModelRequest,
  ToolCall,
} from "@noesis/core";

/**
 * A fake model used to exercise the tool loop without a network or API key.
 *
 * Sampling 1: stream a sentence, then request the echo tool.
 * Sampling 2 (after the tool result is in messages): stream a final answer.
 */
export class ScriptedModelProvider implements ModelProvider {
  private readonly delayMs: number;

  constructor(delayMs = 20) {
    this.delayMs = delayMs;
  }

  async *stream(request: ModelRequest): AsyncIterable<ModelEvent> {
    const lastMessage = request.messages.at(-1);

    if (lastMessage?.role === "tool") {
      const reply = [
        "(This is ScriptedModelProvider's final reply; no real model is connected yet.)",
        `The tool returned: "${lastMessage.content}"`,
      ].join("\n");
      yield* this.streamText(reply);
      yield { type: "completed" };
      return;
    }

    const lastUserMessage = [...request.messages]
      .reverse()
      .find((message) => message.role === "user");
    const text = lastUserMessage?.content ?? "";
    const call: ToolCall = {
      id: "call_echo_1",
      name: "echo",
      arguments: { text },
    };

    yield* this.streamText("Let me call the echo tool to confirm your message.");
    yield { type: "tool_call_complete", call };
    yield { type: "completed" };
  }

  private async *streamText(text: string): AsyncIterable<ModelEvent> {
    const characters = Array.from(text);
    for (let index = 0; index < characters.length; index += 4) {
      if (this.delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.delayMs));
      }
      yield {
        type: "text_delta",
        text: characters.slice(index, index + 4).join(""),
      };
    }
  }
}
