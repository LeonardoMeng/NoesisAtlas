import { describe, expect, it } from "vitest";
import { buildModelRequest, toModelMessage } from "../src/context";
import type { ToolSpec } from "../src/model";
import { Session } from "../src/session";

const echoSpec: ToolSpec = {
  name: "echo",
  description: "Echo.",
  inputSchema: { type: "object" },
};

describe("session history projection", () => {
  it("projects every SessionEvent kind into a ModelMessage", () => {
    expect(toModelMessage({ type: "user_message", content: "hi" })).toEqual({
      role: "user",
      content: "hi",
    });
    expect(
      toModelMessage({
        type: "assistant_message",
        content: "checking",
        toolCalls: [{ id: "call_1", name: "echo", arguments: {} }],
      }),
    ).toEqual({
      role: "assistant",
      content: "checking",
      toolCalls: [{ id: "call_1", name: "echo", arguments: {} }],
    });
    expect(
      toModelMessage({
        type: "tool_result",
        toolCallId: "call_1",
        toolName: "echo",
        content: "ok",
        isError: false,
      }),
    ).toEqual({
      role: "tool",
      toolCallId: "call_1",
      content: "ok",
      isError: false,
    });
  });

  it("builds a ModelRequest snapshot without changing the session", () => {
    let nextId = 0;
    const session = new Session({
      id: "session-1",
      now: () => "2026-12-24T00:00:00.000Z",
      nextId: () => `event-${++nextId}`,
    });
    session.append({ type: "user_message", content: "hi" });
    session.append({ type: "assistant_message", content: "hello" });

    const request = buildModelRequest({
      instructions: "be helpful",
      session,
      tools: [echoSpec],
    });
    session.append({ type: "user_message", content: "later" });

    expect(request).toEqual({
      instructions: "be helpful",
      messages: [
        { role: "user", content: "hi" },
        { role: "assistant", content: "hello" },
      ],
      tools: [echoSpec],
    });
    expect(session.events).toHaveLength(3);
  });
});
