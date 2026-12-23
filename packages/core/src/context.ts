import type { ModelMessage, ModelRequest, ToolSpec } from "./model";
import type { Session, SessionEventDraft } from "./session";

/** Project one canonical session event into a provider-independent message. */
export function toModelMessage(event: SessionEventDraft): ModelMessage {
  switch (event.type) {
    case "user_message":
      return { role: "user", content: event.content };

    case "assistant_message":
      return event.toolCalls && event.toolCalls.length > 0
        ? { role: "assistant", content: event.content, toolCalls: event.toolCalls }
        : { role: "assistant", content: event.content };

    case "tool_result":
      return {
        role: "tool",
        toolCallId: event.toolCallId,
        content: event.content,
        isError: event.isError,
      };
  }
}

export interface BuildModelRequestInput {
  instructions: string;
  session: Session;
  tools?: ToolSpec[];
}

/**
 * Build the next ModelRequest from canonical session history. This is a
 * projection: it never changes the session.
 */
export function buildModelRequest({
  instructions,
  session,
  tools = [],
}: BuildModelRequestInput): ModelRequest {
  return {
    instructions,
    messages: session.events.map(toModelMessage),
    tools: [...tools],
  };
}
