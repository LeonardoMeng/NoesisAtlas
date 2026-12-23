import { describe, expect, it } from "vitest";
import type { ModelEvent, ModelRequest, ToolSpec } from "@noesis/core";
import {
  createResponsesApiRequestBody,
  ResponsesApiError,
  ResponsesApiProvider,
  toResponsesInput,
  translateResponseEvent,
  type FetchLike,
} from "../src/index";
import { collect, streamFromText } from "./helpers";

const echoSpec: ToolSpec = {
  name: "echo",
  description: "Echo the given text.",
  inputSchema: {
    type: "object",
    properties: { text: { type: "string" } },
    required: ["text"],
    additionalProperties: false,
  },
};

const request: ModelRequest = {
  instructions: "You are a learning agent.",
  messages: [
    { role: "user", content: "hello" },
    {
      role: "assistant",
      content: "Checking...",
      toolCalls: [{ id: "call_1", name: "echo", arguments: { text: "hi" } }],
    },
    {
      role: "tool",
      toolCallId: "call_1",
      content: "echo: hi",
      isError: false,
    },
  ],
  tools: [echoSpec],
};

function sseFrom(events: unknown[]): string {
  return events
    .map(
      (event) =>
        `event: ${String((event as { type?: unknown }).type ?? "message")}\n` +
        `data: ${JSON.stringify(event)}\n\n`,
    )
    .join("");
}

function hangingStream(): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start() {
      // Never enqueue or close: used to test idle timeout and cancellation.
    },
  });
}

describe("createResponsesApiRequestBody", () => {
  it("maps instructions, messages, tools and tool results to Responses input items", () => {
    const body = createResponsesApiRequestBody("test-model", request);

    expect(body).toMatchObject({
      model: "test-model",
      stream: true,
      store: false,
      instructions: "You are a learning agent.",
      tool_choice: "auto",
      parallel_tool_calls: true,
    });
    expect(body.input).toEqual([
      {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: "hello" }],
      },
      {
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text: "Checking..." }],
      },
      {
        type: "function_call",
        call_id: "call_1",
        name: "echo",
        arguments: '{"text":"hi"}',
      },
      {
        type: "function_call_output",
        call_id: "call_1",
        output: "echo: hi",
      },
    ]);
    expect(body.tools).toEqual([
      {
        type: "function",
        name: "echo",
        description: "Echo the given text.",
        parameters: echoSpec.inputSchema,
        strict: false,
      },
    ]);
  });

  it("prefixes tool errors and omits empty assistant messages", () => {
    const input = toResponsesInput([
      {
        role: "assistant",
        content: "",
        toolCalls: [{ id: "call_9", name: "echo", arguments: { text: "x" } }],
      },
      {
        role: "tool",
        toolCallId: "call_9",
        content: "bad arguments",
        isError: true,
      },
    ]);

    expect(input).toEqual([
      {
        type: "function_call",
        call_id: "call_9",
        name: "echo",
        arguments: '{"text":"x"}',
      },
      {
        type: "function_call_output",
        call_id: "call_9",
        output: "Error: bad arguments",
      },
    ]);
  });
});

describe("translateResponseEvent", () => {
  it("maps text deltas, function calls and completed", () => {
    expect(
      translateResponseEvent({
        type: "response.output_text.delta",
        delta: "Hello — world",
      }),
    ).toEqual([{ type: "text_delta", text: "Hello — world" }]);

    expect(
      translateResponseEvent({
        type: "response.output_item.done",
        item: {
          type: "function_call",
          id: "fc_1",
          call_id: "call_1",
          name: "echo",
          arguments: '{"text":"hi"}',
        },
      }),
    ).toEqual([
      {
        type: "tool_call_complete",
        call: { id: "call_1", name: "echo", arguments: { text: "hi" } },
      },
    ]);

    expect(
      translateResponseEvent({ type: "response.completed", response: {} }),
    ).toEqual([{ type: "completed" }]);
  });

  it("ignores unknown and non-function output items", () => {
    expect(translateResponseEvent({ type: "response.created" })).toEqual([]);
    expect(
      translateResponseEvent({
        type: "response.output_item.done",
        item: { type: "message", role: "assistant" },
      }),
    ).toEqual([]);
  });

  it("turns failure events into errors", () => {
    expect(() =>
      translateResponseEvent({
        type: "response.failed",
        response: {
          error: { code: "rate_limit_exceeded", message: "slow down" },
        },
      }),
    ).toThrow("rate_limit_exceeded: slow down");

    expect(() =>
      translateResponseEvent({
        type: "response.incomplete",
        response: { incomplete_details: { reason: "max_output_tokens" } },
      }),
    ).toThrow("max_output_tokens");

    expect(() =>
      translateResponseEvent({
        type: "error",
        code: "server_error",
        message: "try again",
      }),
    ).toThrow("server_error: try again");
  });
});

describe("ResponsesApiProvider", () => {
  it("POSTs the request and yields semantic events from a chunked SSE stream", async () => {
    const eventsJson = [
      { type: "response.created", response: { id: "resp_1" } },
      { type: "response.output_text.delta", delta: "hello " },
      {
        type: "response.output_item.done",
        item: {
          type: "function_call",
          call_id: "call_1",
          name: "echo",
          arguments: '{"text":"hi"}',
        },
      },
      { type: "response.completed", response: { id: "resp_1" } },
    ];
    const eventText = sseFrom(eventsJson);

    let receivedUrl = "";
    let receivedInit: RequestInit | undefined;
    const fakeFetch: FetchLike = async (url, init) => {
      receivedUrl = url;
      receivedInit = init;
      return new Response(streamFromText(eventText, 17), {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      });
    };

    const provider = new ResponsesApiProvider({
      apiKey: "sk-test",
      model: "test-model",
      baseUrl: "https://example.test/v1/",
      fetch: fakeFetch,
    });

    const events = await collect(provider.stream(request));

    expect(receivedUrl).toBe("https://example.test/v1/responses");
    expect(receivedInit?.method).toBe("POST");
    const headers = new Headers(receivedInit?.headers);
    expect(headers.get("authorization")).toBe("Bearer sk-test");
    expect(headers.get("content-type")).toBe("application/json");
    const sentBody = JSON.parse(String(receivedInit?.body)) as {
      model?: string;
    };
    expect(sentBody.model).toBe("test-model");

    expect(events).toEqual([
      { type: "text_delta", text: "hello " },
      {
        type: "tool_call_complete",
        call: { id: "call_1", name: "echo", arguments: { text: "hi" } },
      },
      { type: "completed" },
    ] satisfies ModelEvent[]);
  });

  it("throws a readable error when the HTTP request fails", async () => {
    let calls = 0;
    const provider = new ResponsesApiProvider({
      apiKey: "sk-test",
      model: "test-model",
      maxRetries: 3,
      fetch: async () => {
        calls += 1;
        return new Response("invalid api key", {
          status: 401,
          statusText: "Unauthorized",
        });
      },
    });

    await expect(collect(provider.stream(request))).rejects.toThrow(
      /401 Unauthorized.*invalid api key/,
    );
    expect(calls).toBe(1);
  });

  it("throws when the stream ends before response.completed", async () => {
    const eventText = sseFrom([
      { type: "response.output_text.delta", delta: "partial" },
    ]);
    const provider = new ResponsesApiProvider({
      apiKey: "sk-test",
      model: "test-model",
      fetch: async () =>
        new Response(streamFromText(eventText), { status: 200 }),
    });

    await expect(collect(provider.stream(request))).rejects.toThrow(
      "ended before 'completed'",
    );
  });

  it("throws when the server sends response.failed", async () => {
    const eventText = sseFrom([
      {
        type: "response.failed",
        response: { error: { code: "invalid_request", message: "bad input" } },
      },
    ]);
    const provider = new ResponsesApiProvider({
      apiKey: "sk-test",
      model: "test-model",
      fetch: async () =>
        new Response(streamFromText(eventText), { status: 200 }),
    });

    await expect(collect(provider.stream(request))).rejects.toThrow(
      "invalid_request: bad input",
    );
  });

  it("retries retryable HTTP failures when no event has been emitted", async () => {
    let calls = 0;
    const provider = new ResponsesApiProvider({
      apiKey: "sk-test",
      model: "test-model",
      maxRetries: 1,
      retryBaseDelayMs: 0,
      fetch: async () => {
        calls += 1;
        if (calls === 1) {
          return new Response("busy", {
            status: 503,
            statusText: "Service Unavailable",
          });
        }
        return new Response(
          streamFromText(
            sseFrom([
              { type: "response.output_text.delta", delta: "ok" },
              { type: "response.completed" },
            ]),
          ),
          { status: 200 },
        );
      },
    });

    const events = await collect(provider.stream(request));

    expect(calls).toBe(2);
    expect(events).toEqual([
      { type: "text_delta", text: "ok" },
      { type: "completed" },
    ]);
  });

  it("honors Retry-After instead of the exponential backoff delay", async () => {
    let calls = 0;
    const provider = new ResponsesApiProvider({
      apiKey: "sk-test",
      model: "test-model",
      maxRetries: 1,
      retryBaseDelayMs: 10_000,
      fetch: async () => {
        calls += 1;
        if (calls === 1) {
          return new Response("rate limited", {
            status: 429,
            statusText: "Too Many Requests",
            headers: { "retry-after": "0" },
          });
        }
        return new Response(
          streamFromText(sseFrom([{ type: "response.completed" }])),
          { status: 200 },
        );
      },
    });

    const startedAt = Date.now();
    const events = await collect(provider.stream(request));

    expect(Date.now() - startedAt).toBeLessThan(1_000);
    expect(events).toEqual([{ type: "completed" }]);
  });

  it("stops after maxRetries retryable failures", async () => {
    let calls = 0;
    const provider = new ResponsesApiProvider({
      apiKey: "sk-test",
      model: "test-model",
      maxRetries: 2,
      retryBaseDelayMs: 0,
      fetch: async () => {
        calls += 1;
        return new Response("overloaded", {
          status: 503,
          statusText: "Service Unavailable",
        });
      },
    });

    const error = await collect(provider.stream(request)).catch(
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(ResponsesApiError);
    expect((error as ResponsesApiError).kind).toBe("http");
    expect((error as ResponsesApiError).status).toBe(503);
    expect(calls).toBe(3);
  });

  it("retries after an idle timeout when no event has been emitted", async () => {
    let calls = 0;
    const provider = new ResponsesApiProvider({
      apiKey: "sk-test",
      model: "test-model",
      idleTimeoutMs: 20,
      maxRetries: 1,
      retryBaseDelayMs: 0,
      fetch: async () => {
        calls += 1;
        if (calls === 1) {
          return new Response(hangingStream(), { status: 200 });
        }
        return new Response(
          streamFromText(
            sseFrom([
              { type: "response.output_text.delta", delta: "after retry" },
              { type: "response.completed" },
            ]),
          ),
          { status: 200 },
        );
      },
    });

    const events = await collect(provider.stream(request));

    expect(calls).toBe(2);
    expect(events).toEqual([
      { type: "text_delta", text: "after retry" },
      { type: "completed" },
    ]);
  });

  it("does not transparently retry after a text delta was already emitted", async () => {
    let calls = 0;
    const provider = new ResponsesApiProvider({
      apiKey: "sk-test",
      model: "test-model",
      maxRetries: 2,
      retryBaseDelayMs: 0,
      fetch: async () => {
        calls += 1;
        return new Response(
          streamFromText(
            sseFrom([
              { type: "response.output_text.delta", delta: "partial" },
            ]),
          ),
          { status: 200 },
        );
      },
    });

    const iterator = provider.stream(request)[Symbol.asyncIterator]();
    expect(await iterator.next()).toEqual({
      done: false,
      value: { type: "text_delta", text: "partial" },
    });
    await expect(iterator.next()).rejects.toThrow(
      "ended before 'completed'",
    );
    expect(calls).toBe(1);
  });

  it("aborts an in-flight stream and does not retry", async () => {
    let calls = 0;
    const provider = new ResponsesApiProvider({
      apiKey: "sk-test",
      model: "test-model",
      maxRetries: 2,
      fetch: async () => {
        calls += 1;
        return new Response(hangingStream(), { status: 200 });
      },
    });
    const controller = new AbortController();
    const pending = collect(
      provider.stream(request, { signal: controller.signal }),
    );

    setTimeout(() => controller.abort(), 10);

    await expect(pending).rejects.toThrow("Model request aborted");
    expect(calls).toBe(1);
  });

  it("does not start a fetch when the signal is already aborted", async () => {
    let calls = 0;
    const provider = new ResponsesApiProvider({
      apiKey: "sk-test",
      model: "test-model",
      fetch: async () => {
        calls += 1;
        return new Response("unexpected", { status: 200 });
      },
    });
    const controller = new AbortController();
    controller.abort();

    await expect(
      collect(provider.stream(request, { signal: controller.signal })),
    ).rejects.toThrow("Model request aborted");
    expect(calls).toBe(0);
  });
});
