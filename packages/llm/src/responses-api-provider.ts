import type {
  ModelEvent,
  ModelMessage,
  ModelProvider,
  ModelRequest,
  ModelStreamOptions,
  ToolCall,
} from "@noesis/core";
import {
  parseSseStream,
  SseAbortedError,
  SseIdleTimeoutError,
} from "./sse";

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_IDLE_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_BASE_DELAY_MS = 500;
const MAX_ERROR_BODY_CHARS = 500;

export type ResponsesApiErrorKind =
  | "aborted"
  | "http"
  | "idle_timeout"
  | "incomplete"
  | "network"
  | "response_failed"
  | "stream_error";

export interface ResponsesApiErrorOptions {
  retryable?: boolean;
  status?: number;
  retryAfterMs?: number;
  cause?: unknown;
}

export class ResponsesApiError extends Error {
  readonly kind: ResponsesApiErrorKind;
  readonly retryable: boolean;
  readonly status?: number;
  readonly retryAfterMs?: number;

  constructor(
    kind: ResponsesApiErrorKind,
    message: string,
    options: ResponsesApiErrorOptions = {},
  ) {
    super(
      message,
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = "ResponsesApiError";
    this.kind = kind;
    this.retryable = options.retryable ?? false;
    this.status = options.status;
    this.retryAfterMs = options.retryAfterMs;
  }
}

export interface ResponsesApiProviderOptions {
  apiKey: string;
  model: string;
  /** Defaults to https://api.openai.com/v1 */
  baseUrl?: string;
  /** Defaults to 30 seconds, measured between SSE messages. */
  idleTimeoutMs?: number;
  /** Retries after the first attempt. Defaults to 2. */
  maxRetries?: number;
  /** First backoff delay; doubles on each retry. Defaults to 500ms. */
  retryBaseDelayMs?: number;
  /** Injectable for tests. Defaults to global fetch. */
  fetch?: FetchLike;
}

/**
 * Calls OpenAI's Responses API (`POST /responses`) with stream: true and
 * translates the raw SSE stream into NoesisAtlas ModelEvents.
 *
 * Retries happen only before any ModelEvent has been yielded. Once text or a
 * tool call has been handed to the caller, a failure is surfaced instead of
 * replaying visible output.
 */
export class ResponsesApiProvider implements ModelProvider {
  private readonly endpoint: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly fetchFn: FetchLike;
  private readonly idleTimeoutMs: number;
  private readonly maxRetries: number;
  private readonly retryBaseDelayMs: number;

  constructor(options: ResponsesApiProviderOptions) {
    const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
    this.endpoint = `${baseUrl.replace(/\/+$/, "")}/responses`;
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.fetchFn = options.fetch ?? fetch;
    this.idleTimeoutMs = options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
    this.maxRetries = Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES);
    this.retryBaseDelayMs = Math.max(
      0,
      options.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS,
    );
  }

  async *stream(
    request: ModelRequest,
    options?: ModelStreamOptions,
  ): AsyncIterable<ModelEvent> {
    const signal = options?.signal;
    let retries = 0;

    while (true) {
      let emitted = false;
      try {
        for await (const event of this.streamOnce(request, signal)) {
          emitted = true;
          yield event;
          if (event.type === "completed") {
            return;
          }
        }
        throw new ResponsesApiError(
          "stream_error",
          "Model stream ended before 'completed'",
          { retryable: true },
        );
      } catch (cause) {
        const error = toResponsesApiError(cause, signal);
        if (
          !error.retryable ||
          emitted ||
          retries >= this.maxRetries ||
          signal?.aborted
        ) {
          throw error;
        }

        const delay = this.retryDelay(error, retries);
        retries += 1;
        await sleepWithSignal(delay, signal);
      }
    }
  }

  private retryDelay(error: ResponsesApiError, retryIndex: number): number {
    if (error.retryAfterMs !== undefined) {
      return Math.max(0, error.retryAfterMs);
    }
    return this.retryBaseDelayMs * 2 ** retryIndex;
  }

  private async *streamOnce(
    request: ModelRequest,
    signal: AbortSignal | undefined,
  ): AsyncIterable<ModelEvent> {
    if (signal?.aborted) {
      throw new ResponsesApiError("aborted", "Model request aborted", {
        retryable: false,
      });
    }

    const response = await this.fetchFn(this.endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(createResponsesApiRequestBody(this.model, request)),
      signal,
    });

    if (!response.ok) {
      const body = await response.text();
      const detail = body.trim().slice(0, MAX_ERROR_BODY_CHARS);
      throw new ResponsesApiError(
        "http",
        `Responses API request failed: ${response.status} ${response.statusText}` +
          (detail ? ` — ${detail}` : ""),
        {
          retryable: isRetryableStatus(response.status),
          status: response.status,
          retryAfterMs: parseRetryAfterMs(response.headers.get("retry-after")),
        },
      );
    }

    if (!response.body) {
      throw new ResponsesApiError(
        "stream_error",
        "Responses API response has no body",
        { retryable: false },
      );
    }

    for await (const message of parseSseStream(response.body, {
      signal,
      idleTimeoutMs: this.idleTimeoutMs,
    })) {
      if (message.data === "[DONE]") {
        continue;
      }

      let payload: unknown;
      try {
        payload = JSON.parse(message.data);
      } catch {
        // A malformed non-terminal event is skipped. If the stream then ends
        // without response.completed, the completion check below still fails.
        continue;
      }

      for (const event of translateResponseEvent(payload)) {
        yield event;
        if (event.type === "completed") {
          return;
        }
      }
    }

    throw new ResponsesApiError(
      "stream_error",
      "Model stream ended before 'completed'",
      { retryable: true },
    );
  }
}

export function createResponsesApiRequestBody(
  model: string,
  request: ModelRequest,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model,
    stream: true,
    store: false,
    instructions: request.instructions,
    input: toResponsesInput(request.messages),
    tools: request.tools.map((tool) => ({
      type: "function",
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
      strict: false,
    })),
    tool_choice: "auto",
  };

  if (request.tools.length > 0) {
    body.parallel_tool_calls = true;
  }

  return body;
}

export function toResponsesInput(
  messages: ModelMessage[],
): Record<string, unknown>[] {
  const input: Record<string, unknown>[] = [];

  for (const message of messages) {
    if (message.role === "user") {
      input.push({
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: message.content }],
      });
      continue;
    }

    if (message.role === "assistant") {
      if (message.content.length > 0) {
        input.push({
          type: "message",
          role: "assistant",
          content: [{ type: "output_text", text: message.content }],
        });
      }

      for (const call of message.toolCalls ?? []) {
        input.push({
          type: "function_call",
          call_id: call.id,
          name: call.name,
          arguments: JSON.stringify(call.arguments ?? {}),
        });
      }
      continue;
    }

    input.push({
      type: "function_call_output",
      call_id: message.toolCallId,
      output: message.isError ? `Error: ${message.content}` : message.content,
    });
  }

  return input;
}

export function translateResponseEvent(payload: unknown): ModelEvent[] {
  if (!isRecord(payload) || typeof payload.type !== "string") {
    return [];
  }

  switch (payload.type) {
    case "response.output_text.delta":
      return typeof payload.delta === "string"
        ? [{ type: "text_delta", text: payload.delta }]
        : [];

    case "response.output_item.done": {
      const call = toolCallFromItem(payload.item);
      return call ? [{ type: "tool_call_complete", call }] : [];
    }

    case "response.completed":
      return [{ type: "completed" }];

    case "response.failed": {
      const info = responseErrorInfo(payload);
      throw new ResponsesApiError(
        "response_failed",
        `Responses API failed: ${formatErrorInfo(info)}`,
        { retryable: isRetryableErrorCode(info.code) },
      );
    }

    case "response.incomplete":
      throw new ResponsesApiError(
        "incomplete",
        `Responses API incomplete: ${incompleteReason(payload)}`,
        { retryable: false },
      );

    case "error": {
      const info = responseErrorInfo(payload);
      throw new ResponsesApiError(
        "stream_error",
        `Responses API stream error: ${formatErrorInfo(info)}`,
        { retryable: isRetryableErrorCode(info.code) },
      );
    }

    default:
      // Unknown events are ignored so API additions do not break the stream.
      return [];
  }
}

function toolCallFromItem(item: unknown): ToolCall | undefined {
  if (!isRecord(item) || item.type !== "function_call") {
    return undefined;
  }
  if (typeof item.call_id !== "string" || typeof item.name !== "string") {
    return undefined;
  }

  let args: unknown = {};
  if (typeof item.arguments === "string" && item.arguments.trim() !== "") {
    try {
      args = JSON.parse(item.arguments);
    } catch {
      args = {};
    }
  }

  return { id: item.call_id, name: item.name, arguments: args };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function isRetryableErrorCode(code: string | undefined): boolean {
  return (
    code === "rate_limit_exceeded" ||
    code === "server_error" ||
    code === "server_is_overloaded" ||
    code === "overloaded"
  );
}

function parseRetryAfterMs(value: string | null): number | undefined {
  if (value === null) {
    return undefined;
  }

  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed) * 1000;
  }

  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) {
    return undefined;
  }
  return Math.max(0, date - Date.now());
}

function responseErrorInfo(payload: Record<string, unknown>): {
  code?: string;
  message?: string;
} {
  const response = isRecord(payload.response) ? payload.response : undefined;
  const error =
    response && isRecord(response.error)
      ? response.error
      : isRecord(payload.error)
        ? payload.error
        : undefined;

  const code =
    error && typeof error.code === "string"
      ? error.code
      : typeof payload.code === "string"
        ? payload.code
        : undefined;
  const message =
    error && typeof error.message === "string"
      ? error.message
      : typeof payload.message === "string"
        ? payload.message
        : undefined;

  return { code, message };
}

function formatErrorInfo(info: { code?: string; message?: string }): string {
  return [info.code, info.message].filter(Boolean).join(": ") || "unknown error";
}

function incompleteReason(payload: Record<string, unknown>): string {
  const response = isRecord(payload.response) ? payload.response : undefined;
  const details =
    response && isRecord(response.incomplete_details)
      ? response.incomplete_details
      : undefined;
  return typeof details?.reason === "string" ? details.reason : "unknown reason";
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function toResponsesApiError(
  cause: unknown,
  signal: AbortSignal | undefined,
): ResponsesApiError {
  if (cause instanceof ResponsesApiError) {
    return cause;
  }

  if (cause instanceof SseIdleTimeoutError) {
    return new ResponsesApiError("idle_timeout", cause.message, {
      retryable: true,
      cause,
    });
  }

  if (
    cause instanceof SseAbortedError ||
    signal?.aborted ||
    isAbortError(cause)
  ) {
    return new ResponsesApiError("aborted", "Model request aborted", {
      retryable: false,
      cause,
    });
  }

  const message = cause instanceof Error ? cause.message : String(cause);
  return new ResponsesApiError(
    "network",
    `Responses API network error: ${message}`,
    { retryable: true, cause },
  );
}

async function sleepWithSignal(
  ms: number,
  signal: AbortSignal | undefined,
): Promise<void> {
  if (signal?.aborted) {
    throw new ResponsesApiError("aborted", "Model request aborted", {
      retryable: false,
    });
  }
  if (ms <= 0) {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    function onAbort(): void {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      reject(
        new ResponsesApiError("aborted", "Model request aborted", {
          retryable: false,
        }),
      );
    }

    timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
