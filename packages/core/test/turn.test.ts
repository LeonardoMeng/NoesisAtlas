import { describe, expect, it } from "vitest";
import type { CoreEvent } from "../src/core-event";
import type {
  ModelEvent,
  ModelProvider,
  ModelRequest,
  ToolCall,
} from "../src/model";
import { Session, type SessionEvent } from "../src/session";
import { ToolRegistry, type ToolDefinition } from "../src/tools";
import { runTurn } from "../src/turn";

const instructions = "You are NoesisAtlas, a learning agent.";
const at = "2026-12-24T00:00:00.000Z";

function makeSession(): Session {
  let nextId = 0;
  return new Session({
    id: "session-test",
    now: () => at,
    nextId: () => `event-${++nextId}`,
  });
}

function fakeModel(events: ModelEvent[]): ModelProvider {
  return {
    async *stream() {
      yield* events;
    },
  };
}

function recordedModel(
  steps: ModelEvent[][],
): ModelProvider & { requests: ModelRequest[] } {
  const requests: ModelRequest[] = [];
  return {
    requests,
    async *stream(input) {
      requests.push(input);
      const stepEvents = steps[requests.length - 1];
      if (!stepEvents) {
        throw new Error(`No scripted step for request #${requests.length}`);
      }
      yield* stepEvents;
    },
  };
}

async function collect(iterable: AsyncIterable<CoreEvent>): Promise<CoreEvent[]> {
  const events: CoreEvent[] = [];
  for await (const event of iterable) {
    events.push(event);
  }
  return events;
}

function makeEchoTool(executions: unknown[]): ToolDefinition {
  return {
    spec: {
      name: "echo",
      description: "Echo the given text.",
      inputSchema: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
      },
    },
    execute(args) {
      executions.push(args);
      return { content: `echo: ${(args as { text: string }).text}` };
    },
  };
}

function echoCall(id = "call_echo_1", text = "hello"): ToolCall {
  return { id, name: "echo", arguments: { text } };
}

describe("runTurn", () => {
  it("answers a tool call that an earlier run left open", async () => {
    const session = makeSession();
    session.append({ type: "user_message", content: "Hi" });
    session.append({ type: "assistant_message", content: "", toolCalls: [echoCall()] });
    const model = recordedModel([[{ type: "completed" }]]);
    await collect(runTurn({ model, session, userInput: "Still there?", instructions }));
    expect(model.requests[0]?.messages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
      "tool",
      "user",
    ]);
  });

  it("turns model text deltas into CoreEvents and appends canonical events", async () => {
    const session = makeSession();
    const events = await collect(
      runTurn({
        model: fakeModel([
          { type: "text_delta", text: "hello" },
          { type: "text_delta", text: " world" },
          { type: "completed" },
        ]),
        session,
        userInput: "hi",
        instructions,
      }),
    );

    expect(events).toEqual([
      { type: "turn_started" },
      { type: "assistant_text_delta", text: "hello" },
      { type: "assistant_text_delta", text: " world" },
      { type: "turn_completed" },
    ]);
    expect(session.events).toEqual([
      { id: "event-1", at, type: "user_message", content: "hi" },
      {
        id: "event-2",
        at,
        type: "assistant_message",
        content: "hello world",
      },
    ]);
  });

  it("rejects a stream that ends before completed without appending a partial message", async () => {
    const session = makeSession();
    await expect(
      collect(
        runTurn({
          model: fakeModel([{ type: "text_delta", text: "cut off" }]),
          session,
          userInput: "hello",
          instructions,
        }),
      ),
    ).rejects.toThrow("ended before 'completed'");

    expect(session.events).toEqual([
      { id: "event-1", at, type: "user_message", content: "hello" },
    ]);
  });

  it("projects the current session into the model request", async () => {
    const tools = new ToolRegistry();
    tools.register(makeEchoTool([]));
    const model = recordedModel([[{ type: "completed" }]]);
    const session = makeSession();

    await collect(
      runTurn({
        model,
        session,
        userInput: "hello",
        instructions,
        tools,
      }),
    );

    expect(model.requests).toHaveLength(1);
    expect(model.requests[0]).toEqual({
      instructions,
      messages: [{ role: "user", content: "hello" }],
      tools: tools.specs(),
    });
  });

  it("stops consuming the model after completed", async () => {
    let pulledAfterCompleted = false;
    const model: ModelProvider = {
      async *stream() {
        yield { type: "completed" };
        pulledAfterCompleted = true;
        yield { type: "text_delta", text: "must not be read" };
      },
    };

    const events = await collect(
      runTurn({
        model,
        session: makeSession(),
        userInput: "hello",
        instructions,
      }),
    );

    expect(events).toEqual([
      { type: "turn_started" },
      { type: "turn_completed" },
    ]);
    expect(pulledAfterCompleted).toBe(false);
  });

  it("runs a tool and rebuilds the next request from session events", async () => {
    const executions: unknown[] = [];
    const tools = new ToolRegistry();
    tools.register(makeEchoTool(executions));

    const model = recordedModel([
      [
        { type: "text_delta", text: "Let me check. " },
        { type: "tool_call_complete", call: echoCall() },
        { type: "completed" },
      ],
      [
        { type: "text_delta", text: "The answer is hello." },
        { type: "completed" },
      ],
    ]);
    const session = makeSession();

    const events = await collect(
      runTurn({
        model,
        session,
        userInput: "hello",
        instructions,
        tools,
      }),
    );

    expect(executions).toEqual([{ text: "hello" }]);
    expect(model.requests).toHaveLength(2);
    expect(model.requests[0]?.messages).toEqual([
      { role: "user", content: "hello" },
    ]);
    expect(model.requests[1]?.messages).toEqual([
      { role: "user", content: "hello" },
      {
        role: "assistant",
        content: "Let me check. ",
        toolCalls: [echoCall()],
      },
      {
        role: "tool",
        toolCallId: "call_echo_1",
        content: "echo: hello",
        isError: false,
      },
    ]);

    expect(session.events).toEqual([
      { id: "event-1", at, type: "user_message", content: "hello" },
      {
        id: "event-2",
        at,
        type: "assistant_message",
        content: "Let me check. ",
        toolCalls: [echoCall()],
      },
      {
        id: "event-3",
        at,
        type: "tool_result",
        toolCallId: "call_echo_1",
        toolName: "echo",
        content: "echo: hello",
        isError: false,
      },
      {
        id: "event-4",
        at,
        type: "assistant_message",
        content: "The answer is hello.",
      },
    ]);

    expect(events).toEqual([
      { type: "turn_started" },
      { type: "assistant_text_delta", text: "Let me check. " },
      {
        type: "tool_call_started",
        callId: "call_echo_1",
        name: "echo",
        arguments: { text: "hello" },
      },
      {
        type: "tool_call_completed",
        callId: "call_echo_1",
        name: "echo",
        content: "echo: hello",
        isError: false,
      },
      { type: "assistant_text_delta", text: "The answer is hello." },
      { type: "turn_completed" },
    ]);
  });

  it("executes several tool calls and appends both results to the session", async () => {
    const executions: unknown[] = [];
    const tools = new ToolRegistry();
    tools.register(makeEchoTool(executions));

    const first = echoCall("call_1", "one");
    const second = echoCall("call_2", "two");
    const model = recordedModel([
      [
        { type: "tool_call_complete", call: first },
        { type: "tool_call_complete", call: second },
        { type: "completed" },
      ],
      [{ type: "completed" }],
    ]);
    const session = makeSession();

    await collect(
      runTurn({
        model,
        session,
        userInput: "hello",
        instructions,
        tools,
      }),
    );

    expect(executions).toEqual([{ text: "one" }, { text: "two" }]);
    expect(model.requests[1]?.messages.slice(-2)).toEqual([
      {
        role: "tool",
        toolCallId: "call_1",
        content: "echo: one",
        isError: false,
      },
      {
        role: "tool",
        toolCallId: "call_2",
        content: "echo: two",
        isError: false,
      },
    ]);
    expect(session.events.filter((event) => event.type === "tool_result")).toEqual([
      {
        id: "event-3",
        at,
        type: "tool_result",
        toolCallId: "call_1",
        toolName: "echo",
        content: "echo: one",
        isError: false,
      },
      {
        id: "event-4",
        at,
        type: "tool_result",
        toolCallId: "call_2",
        toolName: "echo",
        content: "echo: two",
        isError: false,
      },
    ]);
  });

  it("appends an unknown-tool error as a tool result and continues", async () => {
    const missing: ToolCall = {
      id: "call_missing",
      name: "missing",
      arguments: {},
    };
    const model = recordedModel([
      [
        { type: "tool_call_complete", call: missing },
        { type: "completed" },
      ],
      [
        { type: "text_delta", text: "ok" },
        { type: "completed" },
      ],
    ]);
    const session = makeSession();

    const events = await collect(
      runTurn({
        model,
        session,
        userInput: "hello",
        instructions,
        tools: new ToolRegistry(),
      }),
    );

    expect(events).toContainEqual({
      type: "tool_call_completed",
      callId: "call_missing",
      name: "missing",
      content: "Tool not found: missing",
      isError: true,
    });
    expect(model.requests).toHaveLength(2);
    expect(model.requests[1]?.messages.at(-1)).toEqual({
      role: "tool",
      toolCallId: "call_missing",
      content: "Tool not found: missing",
      isError: true,
    });
    expect(session.events).toContainEqual({
      id: "event-3",
      at,
      type: "tool_result",
      toolCallId: "call_missing",
      toolName: "missing",
      content: "Tool not found: missing",
      isError: true,
    });
  });

  it("turns a thrown tool error into a tool result and keeps going", async () => {
    const tools = new ToolRegistry();
    tools.register({
      spec: {
        name: "boom",
        description: "Always fails.",
        inputSchema: { type: "object" },
      },
      execute() {
        throw new Error("kaput");
      },
    });
    const call: ToolCall = { id: "call_boom", name: "boom", arguments: {} };
    const model = recordedModel([
      [
        { type: "tool_call_complete", call },
        { type: "completed" },
      ],
      [{ type: "completed" }],
    ]);

    const events = await collect(
      runTurn({
        model,
        session: makeSession(),
        userInput: "hello",
        instructions,
        tools,
      }),
    );

    expect(events).toContainEqual({
      type: "tool_call_completed",
      callId: "call_boom",
      name: "boom",
      content: 'Tool "boom" failed: kaput',
      isError: true,
    });
    expect(model.requests).toHaveLength(2);
  });

  it("fails when maxSteps is exceeded", async () => {
    const tools = new ToolRegistry();
    tools.register(makeEchoTool([]));
    const step = [
      { type: "tool_call_complete", call: echoCall() },
      { type: "completed" },
    ] as ModelEvent[];
    const model = recordedModel([step, step, step]);

    await expect(
      collect(
        runTurn({
          model,
          session: makeSession(),
          userInput: "hello",
          instructions,
          tools,
          maxSteps: 2,
        }),
      ),
    ).rejects.toThrow("maxSteps (2)");
    expect(model.requests).toHaveLength(2);
  });

  it("passes an abort signal through to the model provider", async () => {
    const controller = new AbortController();
    let received: AbortSignal | undefined;
    const model: ModelProvider = {
      async *stream(_request, options) {
        received = options?.signal;
        yield { type: "completed" };
      },
    };

    await collect(
      runTurn({
        model,
        session: makeSession(),
        userInput: "hello",
        instructions,
        signal: controller.signal,
      }),
    );

    expect(received).toBe(controller.signal);
  });

  it("does not call the model or append events when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    let called = false;
    const model: ModelProvider = {
      async *stream() {
        called = true;
        yield { type: "completed" };
      },
    };
    const session = makeSession();

    await expect(
      collect(
        runTurn({
          model,
          session,
          userInput: "hello",
          instructions,
          signal: controller.signal,
        }),
      ),
    ).rejects.toThrow("Turn aborted");
    expect(called).toBe(false);
    expect(session.events).toEqual([]);
  });

  it("stores a result for every tool call when the turn is stopped", async () => {
    const controller = new AbortController();
    const model = recordedModel([
      [
        { type: "tool_call_complete", call: { id: "a", name: "stop", arguments: {} } },
        { type: "tool_call_complete", call: { id: "b", name: "stop", arguments: {} } },
        { type: "completed" },
      ],
    ]);
    let runs = 0;
    const tools = new ToolRegistry();
    tools.register({
      spec: { name: "stop", description: "", inputSchema: {} },
      execute: () => {
        runs++;
        controller.abort();
        return { content: "done" };
      },
    });
    const session = makeSession();

    await expect(
      collect(
        runTurn({
          model,
          session,
          userInput: "hello",
          instructions,
          tools,
          signal: controller.signal,
        }),
      ),
    ).rejects.toThrow("Turn aborted");
    expect(runs).toBe(1);
    expect(
      session.events.flatMap((event) =>
        event.type === "tool_result" ? [[event.toolCallId, event.isError]] : [],
      ),
    ).toEqual([
      ["a", false],
      ["b", true],
    ]);
  });

  it("keeps canonical history across turns and projects it into later requests", async () => {
    const model = recordedModel([
      [
        { type: "text_delta", text: "first answer" },
        { type: "completed" },
      ],
      [
        { type: "text_delta", text: "second answer" },
        { type: "completed" },
      ],
    ]);
    const session = makeSession();

    await collect(
      runTurn({
        model,
        session,
        userInput: "first question",
        instructions,
      }),
    );
    await collect(
      runTurn({
        model,
        session,
        userInput: "second question",
        instructions,
      }),
    );

    expect(model.requests.map((request) => request.messages)).toEqual([
      [{ role: "user", content: "first question" }],
      [
        { role: "user", content: "first question" },
        { role: "assistant", content: "first answer" },
        { role: "user", content: "second question" },
      ],
    ]);
    expect(session.events.map((event) => event.type)).toEqual([
      "user_message",
      "assistant_message",
      "user_message",
      "assistant_message",
    ]);
  });

  it("notifies onSessionEvent for each appended event in order", async () => {
    const observed: SessionEvent[] = [];
    const session = makeSession();

    await collect(
      runTurn({
        model: fakeModel([
          { type: "text_delta", text: "hello" },
          { type: "completed" },
        ]),
        session,
        userInput: "hi",
        instructions,
        onSessionEvent: async (event) => {
          observed.push(event);
        },
      }),
    );

    expect(observed).toEqual(session.events);
    expect(observed.map((event) => event.id)).toEqual([
      "event-1",
      "event-2",
    ]);
  });
});
