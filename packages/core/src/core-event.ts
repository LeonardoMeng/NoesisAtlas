/** Events exposed by core to callers such as the CLI, UI, or MCP. */
export type CoreEvent =
  | { type: "turn_started" }
  | { type: "assistant_text_delta"; text: string }
  | {
      type: "tool_call_started";
      callId: string;
      name: string;
      arguments: unknown;
    }
  | {
      type: "tool_call_completed";
      callId: string;
      name: string;
      content: string;
      isError: boolean;
    }
  | { type: "turn_completed" };
